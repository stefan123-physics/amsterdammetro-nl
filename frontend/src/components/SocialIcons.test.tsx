import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SocialIcons } from "./SocialIcons";

it("links Stefan's four profiles, each in its brand colour class", () => {
  render(<SocialIcons />);
  const links = within(screen.getByRole("list", { name: "Social links" })).getAllByRole("link");
  expect(links.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
    ["LinkedIn", "https://www.linkedin.com/in/stefan-raimon-baudoin/"],
    ["X", "https://x.com/stefan_physics"],
    ["GitHub", "https://github.com/stefan123-physics"],
    ["YouTube", "https://www.youtube.com/@Stefan-Physics"],
  ]);
  expect(links.map((a) => a.querySelector("svg")!.classList[1])).toEqual([
    "social-linkedin", "social-x", "social-github", "social-youtube",
  ]);
});
