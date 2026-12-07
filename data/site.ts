import { currentRole } from "./experience";

/** Site-wide profile and social links. */

export const profile = {
  name: "Shimanta",
  fullName: "Shimanta Krishna Bhuyan",
};

export const socials = [
  { label: "X / Twitter", handle: "@AllDevThings", href: "https://twitter.com/AllDevThings" },
  { label: "GitHub", handle: "ShimantaBhuyan", href: "https://github.com/ShimantaBhuyan" },
  { label: "LinkedIn", handle: "shimantabhuyan", href: "https://www.linkedin.com/in/shimantabhuyan" },
  { label: "Email", handle: "shimantakb@gmail.com", href: "mailto:shimantakb@gmail.com" },
  { label: "Pinterest", handle: "shimantabhuyan", href: "https://in.pinterest.com/shimantabhuyan/" },
];

/** Site-wide share metadata (search results, link previews). public/og.png is the share card. */
export const siteMeta = {
  url: "https://www.devkrishna.in",
  title: "Shimanta Bhuyan — devkrishna",
  description: `${profile.fullName}, ${currentRole.role} at ${currentRole.company}. I build products from the database to the pixels: work, weekend builds you can run, the toolbox and how to say hello.`,
  image: "https://www.devkrishna.in/og.png",
  imageAlt: "I build products from the database to the pixels. A particle portrait of Shimanta beside the devkrishna homepage headline.",
  twitter: "@AllDevThings",
};
