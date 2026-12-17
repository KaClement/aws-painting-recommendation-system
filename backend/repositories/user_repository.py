from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models.models import OAuthAccount, OAuthProvider, User
from backend.repositories.profile_repository import ProfileRepository
from backend.views.schemas import UserCreate


class UserRepository:
    """No commit here: the get_session dependency commits at the end of the request.
    flush() is used when the DB must assign ids or check constraints right away."""

    def __init__(self, session: Session):
        self.session = session

    def create_user_from_oauth(self, data: UserCreate) -> User:
        """First login: create the User and its first OAuthAccount."""
        user = User(
            # users.email is unique: if another user already has this email
            # (same person, other provider), don't merge, leave it empty here.
            # It is still kept on the OAuthAccount as provider_email.
            email=data.email if data.email and not self._email_taken(data.email) else None,
            display_name=data.display_name,
            avatar_url=data.avatar_url,
            handle=ProfileRepository(self.session).free_handle(data.display_name),
            last_login_at=datetime.now(UTC),
        )
        user.oauth_accounts.append(
            OAuthAccount(
                provider=data.provider,
                provider_user_id=data.provider_user_id,
                provider_email=data.email,
            )
        )
        self.session.add(user)
        self.session.flush()
        return user

    def find_by_oauth_account(self, provider: OAuthProvider, provider_user_id: str) -> User | None:
        """Match on the provider's stable id, never on email."""
        stmt = (
            select(User)
            .join(User.oauth_accounts)
            .where(
                OAuthAccount.provider == provider,
                OAuthAccount.provider_user_id == provider_user_id,
            )
        )
        return self.session.scalars(stmt).one_or_none()

    def find_by_id(self, user_id: UUID) -> User | None:
        return self.session.get(User, user_id)

    def update_on_login(self, user: User, data: UserCreate) -> User:
        """Returning login: refresh what the provider may have changed."""
        user.last_login_at = datetime.now(UTC)
        if data.display_name:
            user.display_name = data.display_name
        if data.avatar_url:
            user.avatar_url = data.avatar_url

        for account in user.oauth_accounts:
            if account.provider == data.provider and account.provider_user_id == data.provider_user_id:
                account.provider_email = data.email
                break
        return user

    def get_or_create_from_oauth(self, data: UserCreate) -> User:
        """What the OAuth callback calls."""
        user = self.find_by_oauth_account(data.provider, data.provider_user_id)
        if user is not None:
            return self.update_on_login(user, data)

        # Two simultaneous first logins (e.g. double-click on the callback) can
        # both reach here: the unique (provider, provider_user_id) constraint
        # rejects the second insert, which then reads the row the first one created.
        try:
            with self.session.begin_nested():
                return self.create_user_from_oauth(data)
        except IntegrityError:
            user = self.find_by_oauth_account(data.provider, data.provider_user_id)
            if user is None:
                raise
            return self.update_on_login(user, data)

    def _email_taken(self, email: str) -> bool:
        stmt = select(User.user_id).where(User.email == email)
        return self.session.scalars(stmt).first() is not None
