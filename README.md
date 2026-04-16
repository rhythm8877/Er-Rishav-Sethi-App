# Er. Rishav Sethi – Official App

A cross-platform mobile application built with **React Native** and **Expo** for Er. Rishav Sethi. The app serves as a personal portfolio and community platform, featuring events, blogs, user profiles, and a direct connect form.

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| **Home & Events** | Auto-scrolling image carousel and paginated event feed with sort options (newest/oldest). Tap any event to view full details. |
| **Blogs** | Browse, sort, and bookmark blogs. Supports infinite scroll pagination and offline caching. Blog detail view with full content. |
| **Connect** | Contact form to reach Er. Rishav Sethi directly. Auto-fills user data when logged in. Submissions are stored in Firestore. |
| **Profile** | View and edit profile info (name, email, phone, gender, profile picture). Upload photos via camera or gallery. |
| **Authentication** | Email/password login & registration via Firebase Auth. Includes password reset and a "Skip" option for guest access. |
| **Offline Support** | Graceful offline screen with automatic retry when connectivity is restored. Firestore offline caching for previously loaded data. |
| **Network Awareness** | Real-time network monitoring — automatically shows an offline screen when the connection drops and restores state when it returns. |

---

## 🛠 Tech Stack

- **Framework:** [React Native](https://reactnative.dev/) `0.81` + [Expo](https://expo.dev/) SDK `54`
- **Backend:** [Firebase](https://firebase.google.com/) (Auth, Firestore, Storage)
- **State Management:** React Context API (`UserContext`)
- **Navigation:** Custom screen-based navigation with screen persistence (no react-navigation router used at runtime)
- **Image Handling:** [`expo-image`](https://docs.expo.dev/versions/latest/sdk/image/), [`expo-image-picker`](https://docs.expo.dev/versions/latest/sdk/imagepicker/)
- **Network Detection:** [`@react-native-community/netinfo`](https://github.com/react-native-netinfo/react-native-netinfo)
- **Build System:** [EAS Build](https://docs.expo.dev/build/introduction/)

---

## 📁 Project Structure

```
er-rishav-sethi-app/
├── App.js                    # Root component, screen routing & navigation logic
├── index.js                  # Entry point
├── app.json                  # Expo configuration
├── babel.config.js           # Babel config with react-native-dotenv
├── eas.json                  # EAS Build profiles (APK, AAB, iOS)
├── .env                      # 🔒 Environment variables (gitignored)
├── .env.example              # Template for required env vars
├── assets/                   # App icons, splash screen, placeholder images
└── src/
    ├── firebaseConfig.js     # Firebase initialization (uses env vars)
    ├── LoginScreen.js        # Email/password login + forgot password
    ├── SignupScreen.js       # Registration with profile picture upload
    ├── HomeScreen.js         # Carousel + paginated event feed
    ├── BlogsScreen.js        # Blog list with bookmarks & sorting
    ├── BlogDetailScreen.js   # Full blog content view
    ├── EventDetailScreen.js  # Full event detail view
    ├── ConnectScreen.js      # Contact form
    ├── ProfileScreen.js      # User profile view (logged-in & guest)
    ├── EditProfileScreen.js  # Edit profile info & photo
    ├── SplashScreen.js       # App launch splash screen
    ├── OfflineScreen.js      # No-internet fallback screen
    ├── AuthScreenLayout.js   # Shared layout wrapper for auth screens
    ├── context/
    │   └── UserContext.js    # Global auth & user state provider
    └── utils/
        └── dataCache.js      # In-memory cache with TTL for API data
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>= 18`
- **npm** or **yarn**
- **Expo CLI** — `npm install -g expo-cli` (optional, can use `npx expo` instead)
- A **Firebase project** with Authentication, Firestore, and Storage enabled

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/er-rishav-sethi-app.git
cd er-rishav-sethi-app
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example env file and fill in your Firebase credentials:

```bash
cp .env.example .env
```

Edit `.env` with your Firebase project values:

```env
FIREBASE_API_KEY=your_api_key_here
FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
FIREBASE_MESSAGING_SENDER_ID=your_sender_id
FIREBASE_APP_ID=your_app_id
```

> You can find these values in your [Firebase Console](https://console.firebase.google.com/) → Project Settings → General → Your apps.

### 4. Start the development server

```bash
npx expo start
```

Then:
- Press **`a`** to open on an Android emulator/device
- Press **`i`** to open on an iOS simulator
- Scan the QR code with the **Expo Go** app on your phone

---

## 🔥 Firebase Setup

This app requires the following Firebase services:

### Firestore Collections

| Collection | Description |
|------------|-------------|
| `users` | User profiles (fullName, email, phone, gender, profileImageUrl, createdAt) |
| `events` | Events with fields: `event_title`, `location`, `date_visited`, `event_description`, `event_img` |
| `blogs` | Blog posts with fields: `title`, `blog_content`, `img`, `date_created` |
| `carousel` | Carousel image metadata: `imagePath`, `displayOrder`, `isActive` |
| `connectForm` | Contact form submissions |
| `users/{uid}/bookmarks` | User's bookmarked blog IDs (subcollection) |

### Storage Buckets

| Path | Content |
|------|---------|
| `profileImages/{uid}/` | User profile photos |
| `eventImages/` | Event cover images |
| `blogImages/` | Blog post images |
| `carouselImages/` | Home screen carousel images |

---

## 📦 Building for Production

This project uses [EAS Build](https://docs.expo.dev/build/introduction/). Build profiles are defined in `eas.json`.

```bash
# Android APK
eas build --profile production --platform android

# Android AAB (Play Store)
eas build --profile androidStore --platform android

# iOS
eas build --profile iosProduction --platform ios
```

---

## 🧹 Environment & Security Notes

- **`.env`** is gitignored — never commit secrets to version control.
- **`.env.example`** is committed as a reference for required variables.
- Environment variables are injected at build time via [`react-native-dotenv`](https://github.com/goatandsheep/react-native-dotenv).
- Firebase security rules should be configured for production use.

---

## 📄 License

This project is private and proprietary.

---

## 👤 Developed by

**NITI Technologies** — [nititechnologies.in](https://nititechnologies.in)
# Er-Rishav-Sethi-App
