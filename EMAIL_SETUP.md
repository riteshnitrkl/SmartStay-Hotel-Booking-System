# Email Configuration Guide

This guide explains how to configure email sending for booking confirmations in SMART STAY.

## Setup Instructions

1. **Install Dependencies**
   ```bash
   pip install -r requirements.txt
   ```

2. **Create a `.env` file** in the project root with the following variables:

   ```env
   # Email Configuration
   MAIL_SERVER=smtp.gmail.com
   MAIL_PORT=587
   MAIL_USE_TLS=True
   MAIL_USE_SSL=False
   MAIL_USERNAME=your-email@gmail.com
   MAIL_PASSWORD=your-app-password
   MAIL_DEFAULT_SENDER=your-email@gmail.com
   ```

## Gmail Setup

1. **Enable 2-Factor Authentication** on your Google account
2. **Generate an App Password**:
   - Go to https://myaccount.google.com/apppasswords
   - Select "Mail" and "Other (Custom name)"
   - Enter "SMART STAY" as the name
   - Copy the generated 16-character password
   - Use this password in `MAIL_PASSWORD` (not your regular Gmail password)

## Other Email Providers

### Outlook/Hotmail
```env
MAIL_SERVER=smtp-mail.outlook.com
MAIL_PORT=587
MAIL_USE_TLS=True
MAIL_USE_SSL=False
```

### Yahoo Mail
```env
MAIL_SERVER=smtp.mail.yahoo.com
MAIL_PORT=587
MAIL_USE_TLS=True
MAIL_USE_SSL=False
```

### Custom SMTP Server
```env
MAIL_SERVER=your-smtp-server.com
MAIL_PORT=587
MAIL_USE_TLS=True
MAIL_USE_SSL=False
```

## Testing

After configuration, when a booking is created, a confirmation email will be automatically sent to the guest's email address.

If email is not configured, the booking will still be created successfully, but no email will be sent (a warning will be logged).

## Troubleshooting

- **"Email not configured"**: Make sure `MAIL_USERNAME` and `MAIL_PASSWORD` are set in your `.env` file
- **Authentication errors**: For Gmail, make sure you're using an App Password, not your regular password
- **Connection errors**: Check your firewall and ensure the SMTP port (usually 587) is not blocked

