# METRIO GROUP — IT Support Handbook

A corporate IT Support Knowledge Base and Multi-Step Guide Creator built for **Metrio Group**. Public readers can browse, search, and follow step-by-step guides, while admins and editors can create guides with multi-screenshot steps, per-screenshot instructions, interactive visual annotations, and automatic syncing to Google Sheets and Google Drive.

## Key Features

- **Public Knowledge Base Portal**
  - Searchable guide directory matching guide titles, step titles, step instructions, and per-screenshot instructions.
  - Clean, read-only guide view with shareable direct guide links (`?guide=<id>`).
- **Multi-Step Guide Editor**
  - Locked split-pane workspace on desktop (`Edit Guide` controls stay fixed while the full `Guide Preview` scrolls independently).
  - Add, switch between, and remove steps in one place.
  - Upload **multiple screenshots per step**, reorder them, and write **dedicated instructions for each screenshot**.
- **Visual Annotation Tools & Google Drive Export**
  - Annotate any screenshot directly in the preview with **Arrows**, **Number Markers**, **Circles**, and **Squares** using preset or custom colors, with **Undo** and **Clear** controls.
  - Automatically flattens annotated screenshots into `...-annotated.png` files and saves them to your **Google Drive** folder on **Publish / Save Guide**, while preserving the clean base image so annotations remain editable.
- **Role-Based Access & Google Sheets Backend**
  - **Admin** and **Editor** accounts stored in Google Sheets (`Credentials` tab) with salted password hashing (`setupOnce()` / auto-created database).
  - Admin **Settings** panel to connect and auto-create the Google Sheet database & Drive folder, manage editor accounts, and change passwords.
  - Built-in **Apps Script Code** viewer/downloader (`Code.gs` and standalone `Index.html`).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Backend / Storage:** Google Apps Script (`Code.gs`), Google Sheets (`Guides` & `Credentials`), Google Drive (`Metrio Group Guide Screenshots`)

## Project Structure

```text
├── apps-script/
│   ├── Code.gs              # Google Apps Script backend (Sheets DB, Drive uploads, auth)
│   └── Index.html           # Optional standalone Apps Script Web App UI
├── public/assets/           # Static brand assets
├── src/
│   ├── components/
│   │   ├── AdminSettingsPanel.tsx
│   │   ├── ExportHtmlModal.tsx
│   │   └── StepCanvasStage.tsx
│   ├── services/
│   │   └── appsScriptClient.ts
│   ├── utils/
│   │   ├── appsScriptTemplates.ts
│   │   └── dateFormat.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── .env.example
├── index.html
└── package.json
```

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the development server (port 3000):**
   ```bash
   npm run dev
   ```

3. **Type-check & build for production:**
   ```bash
   npm run lint
   npm run build
   ```

## Environment Variables

Copy `.env.example` to `.env` if deploying or syncing with a live Google Apps Script backend:

```env
VITE_APPS_SCRIPT_URL="https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec"
```

- When `VITE_APPS_SCRIPT_URL` is omitted, the app runs in browser preview mode (or via a `?sheet=<DEPLOYMENT_ID>` link / runtime URL entered in **Admin Dashboard → Settings**).

## Connecting Google Sheets & Google Drive

1. Open [Google Apps Script](https://script.google.com) and create a new project.
2. Copy **`apps-script/Code.gs`** into `Code.gs` (you can also copy/download it from **Apps Script Code** inside the Admin Dashboard).
3. *(Optional)* To run the UI standalone inside Apps Script, create an HTML file named `Index` and paste **`apps-script/Index.html`**.
4. Run `setupOnce` once in the Apps Script editor to authorize Google Sheets and Google Drive permissions.
5. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Copy the `/exec` URL and either:
   - Set `VITE_APPS_SCRIPT_URL` in your hosting environment (e.g., Vercel Project Settings), **or**
   - Sign in as an admin, open **Settings**, paste the `/exec` URL, and click **Auto-Create & Sync Google Sheet**.

> **Default Admin Login (First Run):** `admin` / `admin123` (change immediately in **Admin Dashboard → Settings**).
