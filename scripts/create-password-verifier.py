"""Generate one deployment password verifier using a private terminal prompt."""
import getpass
import hashlib
import secrets
import sys


def main():
    if not sys.stdin.isatty():
        raise SystemExit('Run interactively in a terminal to enter the password privately.')
    password = getpass.getpass('Account password (at least 16 characters): ')
    if len(password) < 16:
        raise SystemExit('Use at least 16 characters.')
    if getpass.getpass('Confirm account password: ') != password:
        raise SystemExit('Passwords differ.')
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 600_000, dklen=32)
    print(f'pbkdf2-sha256:600000:{salt.hex()}:{digest.hex()}')


if __name__ == '__main__':
    main()
