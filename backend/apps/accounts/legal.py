TERMS_VERSION = "1.0"
PRIVACY_VERSION = "1.0"


def get_current_legal_versions():
    return {
        "terms_version": TERMS_VERSION,
        "privacy_version": PRIVACY_VERSION,
    }


def get_user_consent_status(user):
    latest = (
        user.consents.filter(terms_accepted=True, privacy_accepted=True)
        .order_by("-accepted_at", "-id")
        .first()
    )
    accepted_terms_version = latest.terms_version if latest else None
    accepted_privacy_version = latest.privacy_version if latest else None
    needs_renewed = (
        accepted_terms_version != TERMS_VERSION
        or accepted_privacy_version != PRIVACY_VERSION
    )
    return {
        "terms_version": TERMS_VERSION,
        "privacy_version": PRIVACY_VERSION,
        "accepted_terms_version": accepted_terms_version,
        "accepted_privacy_version": accepted_privacy_version,
        "accepted_at": latest.accepted_at.isoformat() if latest else None,
        "needs_renewed_consent": needs_renewed,
    }

