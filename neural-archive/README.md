# Neural Archive

A smart note-taking app with AI categorization and Google Calendar sync.

## Setup

1.  Clone the repository.
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Set up Google Authentication by following the instructions in the "Google Authentication Setup" section below.
4.  Create a `.env` file in the root directory and add your keys:
    ```
    VITE_OPENAI_KEY=your_openai_key_here
    VITE_GOOGLE_CLIENT_ID=your_google_client_id_here
    ```
5.  Run the app:
    ```bash
    npm run dev
    ```

## Google Authentication Setup

To allow users to log in with their own Google accounts, you need to create an OAuth 2.0 client ID in the Google Cloud Platform.

1.  **Create a Google Cloud Platform project:**
    *   Go to the [Google Cloud Console](https://console.cloud.google.com/).
    *   Click the project drop-down and select "New Project".
    *   Give your project a name and click "Create".

2.  **Enable the required APIs:**
    *   In your project dashboard, go to "APIs & Services" > "Library".
    *   Search for and enable the following APIs:
        *   Google Sheets API
        *   Google Calendar API
        *   Google Drive API

3.  **Configure the OAuth consent screen:**
    *   Go to "APIs & Services" > "OAuth consent screen".
    *   Choose "External" as the user type.
    *   Fill in the required application details (app name, user support email, etc.).
    *   On the "Scopes" page, you don't need to add any scopes as the application specifies them dynamically.
    *   On the "Test users" page, you can add your own Google account for testing before publishing the app.
    *   Review and save the consent screen configuration.
    *   Once you are ready, you will need to publish the app to make it available to any Google user.

4.  **Create an OAuth 2.0 client ID:**
    *   Go to "APIs & Services" > "Credentials".
    *   Click "Create Credentials" and select "OAuth client ID".
    *   Choose "Web application" as the application type.
    *   Add the following to "Authorized JavaScript origins":
        *   `http://localhost:5173` (for local development)
        *   The URL where your application will be hosted.
    *   Click "Create".

5.  **Set the environment variable:**
    *   Copy the "Client ID" that was just created.
    *   In your project, create a file named `.env` in the root directory.
    *   Add the following line to the `.env` file, replacing `your_google_client_id_here` with your actual client ID:
        ```
        VITE_GOOGLE_CLIENT_ID=your_google_client_id_here
        ```

Now, when you run the application, you will be able to log in with any Google account.

## Features
- AI auto-categorization (Events, Groceries, Tasks, etc.)
- FullCalendar integration
- Spanish-to-English translation
