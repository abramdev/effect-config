# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅ Yes    |

## Reporting a Vulnerability

If you discover a security vulnerability, please report it responsibly.

### How to Report

1. **Do not** open a public issue
2. Send an email to: abramdev@163.com
3. Include:
   - A description of the vulnerability
   - Steps to reproduce the issue
   - Potential impact
   - Any suggested fixes (if known)

### What to Expect

- You will receive a response within 48 hours
- We will work with you to understand and fix the issue
- We will coordinate a release date for the fix
- You will be credited in the release notes

### Security Best Practices

This library handles configuration files, including:

- File system operations
- Encryption/decryption (when using `encryptionKey`)
- Configuration validation

Recommended practices:

- Use encryption for sensitive data
- Validate config values using schemas
- Never commit configuration files with secrets
- Use appropriate file permissions
- Keep the library updated to the latest version

### Encryption Notes

This library supports AES-256-GCM encryption for configuration files:

- Keys are derived using PBKDF2 with 100,000 iterations
- Salt is generated randomly for new encrypted configs
- Use strong passwords for encryption keys
- Never hardcode encryption keys in your code

## Security Updates

Security updates will be:

- Released as quickly as possible
- Backported to supported versions
- Documented in CHANGELOG.md
- Published via npm with security advisories

### Subscribe to Security Advisories

To receive security advisories:

1. Visit [GitHub Security Advisories](https://github.com/abramdev/electron-effect-config/security/advisories)
2. Click "Watch" -> "Custom" -> "Security alerts"
3. Enable email notifications
