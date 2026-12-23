import type { NextConfig } from "next";

// The dashboard is plain static files, so any free static host can serve it.
const config: NextConfig = { output: "export" };

export default config;
