# Bookworm backlog

Tickets for work after version 1 (v1). Created 2026-12-29.

| ID | Version | Ticket | Why | Done when |
|---|---|---|---|---|
| BW-1 | v2 | Research books in advance | Cuts the wait after a call | Reader pros and cons are saved before any user asks; results load without a live search |
| BW-2 | v2 | Full login: hashed password, same password for a known email, email check, password reset | v1 asks for email only, so anyone who knows an email can sign in as that user | Passwords are stored hashed; a wrong password is rejected; the user can verify email and reset the password |
| BW-3 | v2 | Desktop web layout | v1 is designed for phone screens only | All screens work on a laptop browser |
| BW-4 | v2 | Hindi books | v1 has English books only | A user can ask for and receive Hindi books |
| BW-5 | v2 | Use written book notes in recommendations | What users write should improve the next picks | A note published in "My books" changes later recommendations |
| BW-6 | v3 | Android app (APK) | v1 is a web app | The APK installs and runs the full flow |
| BW-7 | v3 | More languages for voice and books | v1 covers English and Hinglish speech with English books | Bookworm speaks each added language and recommends books in it |
| BW-8 | Not set | Add other ways to collect Reddit data (Apify or similar) | v1 uses Exa; a second source avoids depending on one provider | Reader pros and cons still load if Exa returns no Reddit results |
| BW-9 | Moved to v1 | Hands-free call | Sarvam's voice agent is hands-free by itself, so v1 gets it | The user can talk to Bookworm without tapping |
| BW-10 | v2 | Returning user flow | v1 treats a returning user as a new user | A returning user gets a flow designed for them |
| BW-11 | v2 | Decide on public book notes | v1 notes are private | A decision is recorded on whether others can see notes, with moderation rules if yes |
| BW-12 | v2 | Limit calls per user | v1 has no limit, and each call costs money | A set number of calls per user per day; the next one is refused with a clear message |
| BW-13 | v2 | Send an OTP (one-time code) to the email at every new sign-in | v1 never checks the email, so anyone can type a made-up one and get paid searches, or open another reader's account. Overlaps the email check in BW-2 | Every new sign-in gets a code, for new and known emails; the account opens only after the right code; a wrong or expired code is rejected; code sent and code accepted are tracked as part of this ticket. Needs an email sending service and new consent text |
