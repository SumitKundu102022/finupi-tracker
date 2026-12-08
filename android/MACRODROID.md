# Forwarding with MacroDroid (no app to build)

1. Install MacroDroid and, when prompted, grant **Notification access**.
2. In the web app → **Phone sync keys** → create a key and copy it.
3. Create a macro:
   - **Trigger:** *Device Events → Notification Received* → choose Google Pay, PhonePe, Paytm, SuperPay and your SMS app. Leave "any text" selected.
   - **Constraint (optional):** *Notification text does not contain* `OTP` so one-time passwords never leave the phone.
   - **Action:** *Connectivity → HTTP Request*
     - Method: `POST`
     - URL: `https://YOUR-SERVER/api/transactions/ingest-notification`
     - Content-Type: `application/json`
     - Header: `Authorization: Bearer upik_YOUR_KEY`
     - Body (use the **{…} Magic Text** picker to insert the notification title/text variables; their exact names differ by MacroDroid version):
       ```json
       {
         "app_package": "com.google.android.apps.nbu.paisa.user",
         "title": "<notification title>",
         "body": "<notification text>"
       }
       ```
       Hard-code `app_package` per macro (one macro per app) if your version has no package variable. `received_at` can be omitted: the server then uses the time it receives the request.
4. Disable battery optimisation for MacroDroid so Android doesn't kill it.

MacroDroid does not retry failed requests. If the phone is offline when a payment happens, that notification is lost; the Kotlin forwarder in `android/` queues and retries.
