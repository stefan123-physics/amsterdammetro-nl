import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SocialIcons } from "./SocialIcons";

it("links Stefan's website and four profiles, each in a new tab with its own icon", () => {
  render(<SocialIcons />);
  const links = within(screen.getByRole("list", { name: "Social links" })).getAllByRole("link");
  expect(links.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
    ["Website: stefan.gift", "https://stefan.gift"],
    ["LinkedIn", "https://www.linkedin.com/in/stefan-raimon-baudoin/"],
    ["X", "https://x.com/stefan_physics"],
    ["GitHub", "https://github.com/stefan123-physics"],
    ["YouTube", "https://www.youtube.com/@Stefan-Physics"],
  ]);
  for (const a of links) {
    expect(a).toHaveAttribute("target", "_blank");
    expect(a).toHaveAttribute("rel", "noopener noreferrer");
  }
  expect(links[0].querySelector("svg")).toHaveClass("social-website");
  expect(links.slice(1).map((a) => a.querySelector("svg")!.classList[1])).toEqual([
    "social-linkedin", "social-x", "social-github", "social-youtube",
  ]);
});
