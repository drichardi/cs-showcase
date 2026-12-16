/* Dashboard settings. Nothing here is secret. */
window.ADMIN_CONFIG = {
  // "Sign in with Google" app, from the school's Google Cloud project.
  GOOGLE_CLIENT_ID: "995828673256-6jslv71v52kdb45o05r8dahggq7jsiu2.apps.googleusercontent.com",
  SCHOOL_DOMAIN: "punahou.edu",

  // The dashboard's server program (admin-api/, on Cloudflare Workers).
  API_BASE: "https://cs-work-api.cs-work-api.workers.dev",

  // The published work site. Previews of py5 (Python) sketches load its runtime/
  // (Python in the browser, built from the cs-student-work repo).
  WORK_BASE: "https://drichardi.github.io/cs-student-work/",

  // The student-work repo on GitHub, for each project's "Folder on GitHub" link.
  WORK_REPO: "drichardi/cs-student-work",

  // Used instead whenever this page itself runs on localhost (node admin-api/dev.mjs).
  LOCAL_API_BASE: "http://localhost:8787"
};
