from __future__ import annotations

import http.client
import ipaddress
import socket
from urllib.parse import urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup
from django.core.files.uploadedfile import UploadedFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PDF_BYTES = 25 * 1024 * 1024
MAX_ARTICLE_BYTES = 3 * 1024 * 1024
MAX_REDIRECTS = 5
FETCH_TIMEOUT_SECONDS = 8


class DocumentImportError(ValueError):
    pass


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, host: str, address: str, *args, **kwargs):
        super().__init__(host, *args, **kwargs)
        self.pinned_address = address

    def connect(self):
        self.sock = socket.create_connection(
            (self.pinned_address, self.port),
            self.timeout,
            self.source_address,
        )


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, address: str, *args, **kwargs):
        super().__init__(host, *args, **kwargs)
        self.pinned_address = address

    def connect(self):
        sock = socket.create_connection(
            (self.pinned_address, self.port),
            self.timeout,
            self.source_address,
        )
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def _public_address(hostname: str) -> str:
    try:
        literal = ipaddress.ip_address(hostname)
    except ValueError:
        try:
            records = socket.getaddrinfo(
                hostname,
                None,
                type=socket.SOCK_STREAM,
            )
        except socket.gaierror as exc:
            raise DocumentImportError("The article host could not be resolved.") from exc
        addresses = {record[4][0] for record in records}
    else:
        addresses = {str(literal)}

    if not addresses or any(not ipaddress.ip_address(item).is_global for item in addresses):
        raise DocumentImportError("Article URLs cannot point to private or reserved networks.")
    return sorted(addresses)[0]


def _validated_url(value: str) -> tuple[str, str, int, str]:
    try:
        parsed = urlsplit(value)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise DocumentImportError("Enter a valid public article URL.") from exc

    if (
        parsed.scheme not in ("http", "https")
        or not hostname
        or parsed.username is not None
        or parsed.password is not None
        or (port is not None and port != (443 if parsed.scheme == "https" else 80))
    ):
        raise DocumentImportError("Only public HTTP or HTTPS article URLs are supported.")

    try:
        hostname = hostname.encode("idna").decode("ascii")
    except UnicodeError as exc:
        raise DocumentImportError("Enter a valid public article URL.") from exc
    port = port or (443 if parsed.scheme == "https" else 80)
    address = _public_address(hostname)
    normalized = urlunsplit(
        (
            parsed.scheme,
            parsed.netloc,
            parsed.path or "/",
            parsed.query,
            "",
        )
    )
    return normalized, hostname, port, address


def _fetch_article(url: str) -> tuple[str, str]:
    current_url = url

    for redirect_count in range(MAX_REDIRECTS + 1):
        current_url, hostname, port, address = _validated_url(current_url)
        parsed = urlsplit(current_url)
        path = urlunsplit(("", "", parsed.path or "/", parsed.query, ""))
        host_header = f"[{hostname}]" if ":" in hostname else hostname
        if port != (443 if parsed.scheme == "https" else 80):
            host_header = f"{host_header}:{port}"

        connection_type = (
            _PinnedHTTPSConnection if parsed.scheme == "https" else _PinnedHTTPConnection
        )
        connection = connection_type(
            hostname,
            address,
            port=port,
            timeout=FETCH_TIMEOUT_SECONDS,
        )
        try:
            connection.request(
                "GET",
                path,
                headers={
                    "Host": host_header,
                    "User-Agent": "PageflowReader/1.0",
                    "Accept": "text/html,application/xhtml+xml",
                    "Accept-Encoding": "identity",
                    "Connection": "close",
                },
            )
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                location = response.getheader("Location")
                response.read(1024)
                if not location or redirect_count == MAX_REDIRECTS:
                    raise DocumentImportError("The article URL redirected too many times.")
                next_url = urljoin(current_url, location)
                if parsed.scheme == "https" and urlsplit(next_url).scheme != "https":
                    raise DocumentImportError("Secure article redirects cannot downgrade to HTTP.")
                current_url = next_url
                continue
            if response.status != 200:
                raise DocumentImportError(
                    f"The article server returned HTTP {response.status}."
                )
            content_type = response.getheader("Content-Type", "").split(";", 1)[0].lower()
            if content_type not in ("text/html", "application/xhtml+xml"):
                raise DocumentImportError("The URL did not return an HTML article.")
            body = response.read(MAX_ARTICLE_BYTES + 1)
            if len(body) > MAX_ARTICLE_BYTES:
                raise DocumentImportError("Articles must be smaller than 3 MB.")
            charset = response.headers.get_content_charset() or "utf-8"
            try:
                return body.decode(charset), current_url
            except (LookupError, UnicodeDecodeError):
                return body.decode("utf-8", errors="replace"), current_url
        except (OSError, http.client.HTTPException, TimeoutError) as exc:
            raise DocumentImportError("The article could not be fetched safely.") from exc
        finally:
            connection.close()

    raise DocumentImportError("The article URL redirected too many times.")


def extract_article(url: str) -> dict[str, object]:
    html, final_url = _fetch_article(url)
    soup = BeautifulSoup(html, "html.parser")
    for element in soup(
        ["script", "style", "noscript", "svg", "nav", "header", "footer", "form"]
    ):
        element.decompose()

    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    article = soup.find("article") or soup.find("main") or soup.body or soup
    content = "\n\n".join(
        text
        for text in (
            element.get_text(" ", strip=True)
            for element in article.find_all(["h1", "h2", "h3", "p", "li", "blockquote"])
        )
        if text
    )
    if not content:
        content = article.get_text(" ", strip=True)
    content = content.strip()
    if not content:
        raise DocumentImportError("No readable article text was found at that URL.")

    if not title:
        title = urlsplit(final_url).hostname or "Imported article"
    return {"title": title[:300], "content": content, "url": final_url}


def inspect_pdf(upload: UploadedFile) -> dict[str, object]:
    if upload.size > MAX_PDF_BYTES:
        raise DocumentImportError("PDF files must be 25 MB or smaller.")

    header = upload.read(5)
    upload.seek(0)
    if header != b"%PDF-":
        raise DocumentImportError("The uploaded file is not a valid PDF.")

    try:
        reader = PdfReader(upload, strict=True)
        if reader.is_encrypted:
            raise DocumentImportError("Password-protected PDFs are not supported yet.")
        page_count = len(reader.pages)
        if page_count == 0:
            raise DocumentImportError("The PDF does not contain any pages.")
        metadata_title = reader.metadata.title if reader.metadata else None
    except DocumentImportError:
        raise
    except (PdfReadError, OSError, ValueError, EOFError, IndexError) as exc:
        raise DocumentImportError("The PDF could not be opened. Check that it is valid.") from exc

    title = (metadata_title or upload.name or "Untitled PDF").strip()
    if title.lower().endswith(".pdf"):
        title = title[:-4]
    return {"title": title[:300], "total_units": page_count}
