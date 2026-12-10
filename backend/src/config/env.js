import "dotenv/config";

/**
 * Central configuration object built from environment variables.
 * All env vars should be accessed through this module — never directly via process.env.
 */
const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: parseInt(process.env.PORT, 10) || 5000,

  // Database
  MONGO_URI: process.env.MONGO_URI || "mongodb://localhost:27017/fixbee",

  // CORS
  CORS_ORIGIN: process.env.CORS_ORIGIN || "http://localhost:8081",
  CORS_ORIGINS: (process.env.CORS_ORIGIN || "http://localhost:8081")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || "info",

  // Helpers
  isDev: (process.env.NODE_ENV || "development") === "development",
  isProd: process.env.NODE_ENV === "production",

  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientIds: [
    process.env.GOOGLE_CLIENT_IDS,
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_WEB_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
    process.env.GOOGLE_EXPO_CLIENT_ID,
  ].filter(Boolean).flatMap((value) => value.split(",")).map((value) => value.trim()).filter(Boolean)
    .filter((value, index, values) => values.indexOf(value) === index),
  collegeEmailDomain: process.env.COLLEGE_EMAIL_DOMAIN || "students.git.edu",
  adminEmailDomain: process.env.ADMIN_EMAIL_DOMAIN || "git.edu",
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",


  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME,
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY,
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET,

  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-2.5-flash-lite",

  EMAIL_USER: process.env.EMAIL_USER,
  EMAIL_APP_PASSWORD: process.env.EMAIL_APP_PASSWORD,
};

export default env;
