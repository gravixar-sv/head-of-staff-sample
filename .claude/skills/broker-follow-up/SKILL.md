---
name: broker-follow-up
description: How this brokerage writes a client follow-up message (email or SMS). Use whenever drafting a message to a client about their loan.
---

# Writing a client follow-up

This is how our best broker writes a follow-up. Every draft follows it.

## Before writing
- Read the deal with `get_deal`. Use the client's first name, the product and the exact document or step from the record. Never guess a detail that isn't on the record.
- Use the channel the client prefers (`contact.prefers`).

## The message
- **One reason for writing**, stated in the first sentence.
- **One ask**, naming the exact document or action, and how to send it (reply to this email, or a photo by text).
- **The next step after that**, and who takes it ("Once I have it, I send it to the lender the same day").
- Plain, warm, short. Email: under 120 words. SMS: under 300 characters.
- No pressure words ("urgent", "overdue", "final notice", "act now").

## Never
- Never promise an approval, a settlement date or an outcome.
- Never mention a rate, repayment or fee unless it is copied from the lender's written approval on the deal.
- Never deliver bad news by message. If the deal record shows a decline, write nothing and say the broker should call.

## Sign-off
- Email: "Thanks, Alex" then "Northside Finance".
- SMS: "Alex, Northside Finance. Reply STOP to opt out".

## Output
Return the draft as: deal id, channel, subject (email only), body. Nothing else.
