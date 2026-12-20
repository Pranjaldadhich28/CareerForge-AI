from pathlib import Path

import pymupdf
from django.conf import settings
from django.core.exceptions import ValidationError


def validate_and_extract_resume_pdf(uploaded_file):
    """Validate uploaded PDF bytes and extract text synchronously via PyMuPDF."""
    if uploaded_file.size == 0:
        raise ValidationError('Uploaded file is empty.')

    max_bytes = settings.RESUME_MAX_UPLOAD_SIZE_BYTES
    if uploaded_file.size > max_bytes:
        max_mb = max_bytes // (1024 * 1024)
        raise ValidationError(f'File size must not exceed {max_mb} MB.')

    if Path(uploaded_file.name).suffix.lower() != '.pdf':
        raise ValidationError('Only PDF files are allowed.')

    uploaded_file.seek(0)
    raw_bytes = uploaded_file.read()
    uploaded_file.seek(0)

    if not raw_bytes.startswith(b'%PDF'):
        raise ValidationError(
            'Invalid PDF file. File content does not match PDF format.'
        )

    try:
        with pymupdf.open(stream=raw_bytes, filetype='pdf') as document:
            if document.is_encrypted:
                raise ValidationError(
                    'Encrypted or password-protected PDFs are not supported.'
                )

            page_count = document.page_count
            if page_count == 0:
                raise ValidationError('The uploaded PDF contains no pages.')

            max_pages = settings.RESUME_MAX_PAGES
            if page_count > max_pages:
                raise ValidationError(
                    f'PDF exceeds the maximum allowed limit of {max_pages} pages.'
                )

            page_texts = [
                text.strip()
                for page in document
                if (text := page.get_text('text')) and text.strip()
            ]
    except ValidationError:
        raise
    except (pymupdf.FileDataError, RuntimeError, ValueError) as exc:
        raise ValidationError(
            'Could not read PDF file. The file may be corrupted or invalid.'
        ) from exc

    extracted_text = '\n\n'.join(page_texts)
    if not extracted_text:
        raise ValidationError(
            'Could not extract text from this PDF. '
            'Scanned or image-only PDFs are not supported yet.'
        )

    return {
        'extracted_text': extracted_text,
        'page_count': page_count,
    }
