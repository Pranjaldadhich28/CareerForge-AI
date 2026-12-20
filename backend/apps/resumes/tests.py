from pathlib import Path

import pymupdf
import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APIClient

from apps.resumes.models import Resume

User = get_user_model()
RESUMES_URL = '/api/v1/resumes/'


def make_pdf_bytes(page_texts):
    """Build an in-memory PDF with one page per entry in page_texts."""
    with pymupdf.open() as document:
        for text in page_texts:
            page = document.new_page()
            if text:
                page.insert_text((72, 72), text)
        return document.tobytes()


@pytest.fixture(autouse=True)
def temp_media_root(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / 'media'
    return settings.MEDIA_ROOT


@pytest.fixture
def user_a():
    return User.objects.create_user(
        email='user-a@example.com',
        password='Str0ng!Password#A1',
    )


@pytest.fixture
def user_b():
    return User.objects.create_user(
        email='user-b@example.com',
        password='Str0ng!Password#B2',
    )


@pytest.fixture
def client_a(user_a):
    client = APIClient()
    client.force_authenticate(user=user_a)
    return client


@pytest.fixture
def client_b(user_b):
    client = APIClient()
    client.force_authenticate(user=user_b)
    return client


@pytest.mark.django_db
def test_upload_valid_pdf_success(client_a, user_a, temp_media_root):
    pdf_bytes = make_pdf_bytes(['Jane Doe - Python Developer', 'Experience: Django'])
    uploaded = SimpleUploadedFile(
        'my_resume.pdf',
        pdf_bytes,
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_201_CREATED
    assert set(response.data.keys()) == {
        'id',
        'original_filename',
        'page_count',
        'created_at',
    }
    assert response.data['original_filename'] == 'my_resume.pdf'
    assert response.data['page_count'] == 2

    resume = Resume.objects.get(pk=response.data['id'])
    assert resume.user == user_a
    assert 'Jane Doe - Python Developer' in resume.extracted_text
    assert 'Experience: Django' in resume.extracted_text
    assert resume.file.name.startswith(f'resumes/user_{user_a.id}/')
    assert resume.file.name.endswith('.pdf')
    assert 'my_resume' not in resume.file.name
    assert (temp_media_root / resume.file.name).exists()


@pytest.mark.django_db
def test_upload_non_pdf_rejected(client_a, temp_media_root):
    uploaded = SimpleUploadedFile(
        'resume.txt',
        b'Plain text resume content',
        content_type='text/plain',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_upload_fake_pdf_rejected(client_a, temp_media_root):
    uploaded = SimpleUploadedFile(
        'fake.pdf',
        b'This is not actually a PDF file.',
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_upload_oversized_pdf_rejected(client_a, settings, temp_media_root):
    oversized = b'%PDF-1.4\n' + b'0' * settings.RESUME_MAX_UPLOAD_SIZE_BYTES
    uploaded = SimpleUploadedFile(
        'huge.pdf',
        oversized,
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_upload_corrupt_pdf_rejected(client_a, temp_media_root):
    uploaded = SimpleUploadedFile(
        'corrupt.pdf',
        b'%PDF-1.4\nnot a valid pdf body',
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_upload_textless_pdf_rejected(client_a, temp_media_root):
    blank_pdf = make_pdf_bytes([''])
    uploaded = SimpleUploadedFile(
        'scanned.pdf',
        blank_pdf,
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_upload_exceeding_max_pages_rejected(client_a, settings, temp_media_root):
    too_many_pages = [
        f'Page {index}' for index in range(1, settings.RESUME_MAX_PAGES + 2)
    ]
    uploaded = SimpleUploadedFile(
        'long_resume.pdf',
        make_pdf_bytes(too_many_pages),
        content_type='application/pdf',
    )

    response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert 'file' in response.data
    assert Resume.objects.count() == 0
    assert not temp_media_root.exists() or not any(temp_media_root.rglob('*'))


@pytest.mark.django_db
def test_user_isolation_list_detail_delete(client_a, client_b, temp_media_root):
    uploaded = SimpleUploadedFile(
        'b_resume.pdf',
        make_pdf_bytes(['User B private resume']),
        content_type='application/pdf',
    )
    upload_response = client_b.post(RESUMES_URL, {'file': uploaded}, format='multipart')
    assert upload_response.status_code == status.HTTP_201_CREATED
    resume_id = upload_response.data['id']
    resume = Resume.objects.get(pk=resume_id)
    stored_path = Path(temp_media_root) / resume.file.name

    # User A cannot see User B's resume in list
    list_response = client_a.get(RESUMES_URL)
    assert list_response.status_code == status.HTTP_200_OK
    assert list_response.data == []

    # User A gets 404 (not 403) on detail and delete
    detail_response = client_a.get(f'{RESUMES_URL}{resume_id}/')
    assert detail_response.status_code == status.HTTP_404_NOT_FOUND

    delete_response = client_a.delete(f'{RESUMES_URL}{resume_id}/')
    assert delete_response.status_code == status.HTTP_404_NOT_FOUND

    # User B's DB row and file are still intact
    assert Resume.objects.filter(pk=resume_id).exists()
    assert stored_path.exists()

    # User B can retrieve detail including extracted_text
    owner_detail = client_b.get(f'{RESUMES_URL}{resume_id}/')
    assert owner_detail.status_code == status.HTTP_200_OK
    assert 'User B private resume' in owner_detail.data['extracted_text']


@pytest.mark.django_db
def test_owner_delete_removes_db_row_and_file(client_a, temp_media_root):
    uploaded = SimpleUploadedFile(
        'delete_me.pdf',
        make_pdf_bytes(['Temporary resume']),
        content_type='application/pdf',
    )
    upload_response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')
    resume_id = upload_response.data['id']
    resume = Resume.objects.get(pk=resume_id)
    stored_path = temp_media_root / resume.file.name
    assert stored_path.exists()

    delete_response = client_a.delete(f'{RESUMES_URL}{resume_id}/')

    assert delete_response.status_code == status.HTTP_204_NO_CONTENT
    assert not Resume.objects.filter(pk=resume_id).exists()
    assert not stored_path.exists()


@pytest.mark.django_db
def test_deleting_user_removes_resume_files_via_signal(
    client_a,
    user_a,
    temp_media_root,
):
    uploaded = SimpleUploadedFile(
        'cascade_resume.pdf',
        make_pdf_bytes(['Cascade delete test']),
        content_type='application/pdf',
    )
    upload_response = client_a.post(RESUMES_URL, {'file': uploaded}, format='multipart')
    assert upload_response.status_code == status.HTTP_201_CREATED
    resume = Resume.objects.get(pk=upload_response.data['id'])
    stored_path = temp_media_root / resume.file.name
    assert stored_path.exists()

    user_a.delete()

    assert not Resume.objects.exists()
    assert not stored_path.exists()


@pytest.mark.django_db
def test_unauthenticated_requests_rejected():
    client = APIClient()
    assert client.get(RESUMES_URL).status_code == status.HTTP_401_UNAUTHORIZED
    assert (
        client.post(RESUMES_URL, {}, format='multipart').status_code
        == status.HTTP_401_UNAUTHORIZED
    )
