from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from pymongo.errors import DuplicateKeyError

import auth_store


class FakeCollection:
    def __init__(self, is_users=False):
        self.documents = []
        self.is_users = is_users
        self.next_id = 1

    def insert_one(self, document):
        if self.is_users and any(
            existing["email"] == document["email"] for existing in self.documents
        ):
            raise DuplicateKeyError("duplicate email", code=11000)

        stored = dict(document)
        stored["_id"] = self.next_id
        self.next_id += 1
        self.documents.append(stored)
        return SimpleNamespace(inserted_id=stored["_id"])

    def find_one(self, query):
        for document in self.documents:
            if any(
                document.get(key) != value
                for key, value in query.items()
                if not isinstance(value, dict)
            ):
                continue
            expiry = query.get("expires_at", {}).get("$gt")
            if expiry is not None and not document["expires_at"] > expiry:
                continue
            return document
        return None

    def update_one(self, query, update):
        document = self.find_one(query)
        if document is None:
            return SimpleNamespace(matched_count=0)
        for other in self.documents:
            if other is not document and other.get("email") == update["$set"]["email"]:
                raise DuplicateKeyError("duplicate email", code=11000)
        document.update(update["$set"])
        for key in update.get("$unset", {}):
            document.pop(key, None)
        return SimpleNamespace(matched_count=1)

    def delete_one(self, query):
        self.documents = [
            document for document in self.documents
            if any(document.get(key) != value for key, value in query.items())
        ]


class FakeDatabase:
    def __init__(self):
        self.users = FakeCollection(is_users=True)
        self.sessions = FakeCollection()


class AuthStoreTests(TestCase):
    def setUp(self):
        self.database = FakeDatabase()
        self.database_patch = patch.object(auth_store, "_database", self.database)
        self.database_patch.start()

    def tearDown(self):
        self.database_patch.stop()

    def test_registration_hashes_password_and_login_is_case_insensitive(self):
        user = auth_store.create_user("A Student", "Student@Example.com", "study123")

        self.assertNotEqual(user["password_hash"], "study123")
        self.assertNotIn("password", user)
        authenticated = auth_store.authenticate_user("STUDENT@example.com", "study123")
        self.assertEqual(authenticated["_id"], user["_id"])
        self.assertIsNone(auth_store.authenticate_user("student@example.com", "wrong123"))

    def test_duplicate_email_is_rejected_case_insensitively(self):
        auth_store.create_user("A Student", "student@example.com", "study123")

        with self.assertRaises(auth_store.EmailAlreadyRegistered):
            auth_store.create_user("Another Student", "STUDENT@example.com", "study123")

    def test_session_token_is_hashed_and_can_be_revoked(self):
        user = auth_store.create_user("A Student", "student@example.com", "study123")
        token, max_age = auth_store.create_session(user["_id"])

        self.assertGreater(max_age, 0)
        self.assertNotEqual(
            self.database.sessions.documents[0]["token_hash"], token
        )
        self.assertEqual(auth_store.get_user_for_session(token)["_id"], user["_id"])
        auth_store.delete_session(token)
        self.assertIsNone(auth_store.get_user_for_session(token))

    def test_invalid_email_and_password_are_rejected(self):
        with self.assertRaises(ValueError):
            auth_store.create_user("A Student", "not-an-email", "study123")
        with self.assertRaises(ValueError):
            auth_store.create_user("A Student", "student@example.com", "weakpw")

    def test_session_cookie_is_http_only_and_same_site(self):
        cookie = auth_store.session_cookie("opaque-token", 3600)

        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Lax", cookie)
        self.assertEqual(
            auth_store.session_token_from_cookie(
                "theme=dark; " + cookie.split(";")[0]
            ),
            "opaque-token",
        )
        self.assertEqual(auth_store.session_token_from_cookie(auth_store.cleared_session_cookie()), "")

    def test_profile_fields_and_photo_are_saved_on_the_user(self):
        user = auth_store.create_user("A Student", "student@example.com", "study123")
        updated = auth_store.update_user_profile(
            user["_id"],
            {
                "name": "A Student",
                "email": "student@example.com",
                "role": "Computer Science Student",
                "phone": "555-0100",
                "bio": "Learning one concept at a time.",
            },
            avatar=("image/png", b"\x89PNG\r\n\x1a\nprofile-photo"),
        )

        profile = auth_store.profile_for_user(updated)
        self.assertEqual(profile["role"], "Computer Science Student")
        self.assertEqual(profile["phone"], "555-0100")
        self.assertEqual(profile["bio"], "Learning one concept at a time.")
        self.assertEqual(profile["avatar_url"], "/api/profile/avatar")
        self.assertEqual(bytes(updated["avatar_data"]), b"\x89PNG\r\n\x1a\nprofile-photo")
        self.assertTrue(profile["created_at"])

    def test_invalid_photo_and_duplicate_profile_email_are_rejected(self):
        first = auth_store.create_user("First Student", "first@example.com", "study123")
        auth_store.create_user("Second Student", "second@example.com", "study123")
        fields = {
            "name": "First Student",
            "email": "first@example.com",
            "role": "Student",
            "phone": "",
            "bio": "",
        }

        with self.assertRaises(ValueError):
            auth_store.update_user_profile(
                first["_id"], fields, avatar=("image/png", b"not-an-image")
            )
        with self.assertRaises(auth_store.EmailAlreadyRegistered):
            auth_store.update_user_profile(
                first["_id"],
                {**fields, "email": "SECOND@example.com"},
            )
