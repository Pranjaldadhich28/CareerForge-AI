import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

User = get_user_model()

REGISTER_URL = '/api/v1/auth/register/'
LOGIN_URL = '/api/v1/auth/login/'
REFRESH_URL = '/api/v1/auth/token/refresh/'
ME_URL = '/api/v1/auth/me/'


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def user_payload():
    return {
        'email': 'Alice@Example.com',
        'password': 'Str0ng!Password#2026',
        'first_name': 'Alice',
        'last_name': 'Tester',
    }


@pytest.mark.django_db
def test_register_user_success(api_client, user_payload):
    response = api_client.post(REGISTER_URL, user_payload, format='json')

    assert response.status_code == status.HTTP_201_CREATED
    assert response.data['email'] == 'alice@example.com'
    assert response.data['first_name'] == 'Alice'
    assert response.data['last_name'] == 'Tester'
    assert 'password' not in response.data
    assert 'date_joined' in response.data

    user = User.objects.get(email='alice@example.com')
    assert user.check_password(user_payload['password'])
    assert reverse('accounts:register') == REGISTER_URL


@pytest.mark.django_db
def test_register_duplicate_email_rejected(api_client, user_payload):
    User.objects.create_user(
        email='alice@example.com',
        password=user_payload['password'],
    )

    response = api_client.post(REGISTER_URL, user_payload, format='json')

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data['email'] == ['A user with this email already exists.']


@pytest.mark.django_db
def test_login_returns_jwt_tokens(api_client, user_payload):
    User.objects.create_user(
        email='alice@example.com',
        password=user_payload['password'],
    )

    response = api_client.post(
        LOGIN_URL,
        {'email': 'alice@example.com', 'password': user_payload['password']},
        format='json',
    )

    assert response.status_code == status.HTTP_200_OK
    assert 'access' in response.data
    assert 'refresh' in response.data
    assert reverse('accounts:login') == LOGIN_URL


@pytest.mark.django_db
def test_token_refresh_returns_new_access_token(api_client, user_payload):
    User.objects.create_user(
        email='alice@example.com',
        password=user_payload['password'],
    )
    login_response = api_client.post(
        LOGIN_URL,
        {'email': 'alice@example.com', 'password': user_payload['password']},
        format='json',
    )

    refresh_response = api_client.post(
        REFRESH_URL,
        {'refresh': login_response.data['refresh']},
        format='json',
    )

    assert refresh_response.status_code == status.HTTP_200_OK
    assert 'access' in refresh_response.data
    assert reverse('accounts:token-refresh') == REFRESH_URL


@pytest.mark.django_db
def test_me_with_valid_token(api_client, user_payload):
    User.objects.create_user(
        email='alice@example.com',
        password=user_payload['password'],
        first_name='Alice',
        last_name='Tester',
    )
    login_response = api_client.post(
        LOGIN_URL,
        {'email': 'alice@example.com', 'password': user_payload['password']},
        format='json',
    )
    access_token = login_response.data['access']

    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
    response = api_client.get(ME_URL)

    assert response.status_code == status.HTTP_200_OK
    assert response.data['email'] == 'alice@example.com'
    assert response.data['first_name'] == 'Alice'
    assert response.data['last_name'] == 'Tester'
    assert 'password' not in response.data
    assert reverse('accounts:me') == ME_URL


@pytest.mark.django_db
def test_me_without_token_unauthorized(api_client):
    response = api_client.get(ME_URL)

    assert response.status_code == status.HTTP_401_UNAUTHORIZED
