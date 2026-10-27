export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.sukhnafoods.com").replace(/\/$/, "");
export const SITE_NAME = "Sukhna Foods";

export const ROUTES = ["/", "/products", "/solutions", "/why-sukhna", "/our-story", "/contact"] as const;
