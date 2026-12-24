"use client";
import { useEffect, useRef } from "react";
import { animate, createScope, createTimeline, onScroll, splitText, spring, stagger, svg } from "animejs";

/** All landing page motion. With reduced motion on, nothing here runs and CSS lays the page out flat. */
export function Motion({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scope = createScope({ root, mediaQueries: { still: "(prefers-reduced-motion: reduce)", wide: "(min-width: 900px)" } }).add((self) => {
      const { still, wide } = self!.matches;
      if (still) return;
      const settle = spring({ bounce: 0, duration: 900 });

      // Arrival: the headline sets, the machine lands, then its models heat up one by one.
      const { words } = splitText(".hero h1", { words: true });
      const hero = root.current!.querySelector<HTMLElement>(".hero")!;
      hero.style.animation = "none"; // the CSS fallback would override what we set below
      hero.style.opacity = "1";
      animate(words, { translateY: ["0.6em", 0], opacity: [0, 1], delay: stagger(90), ease: settle });
      animate(".hero > p, .hero .actions", { translateY: [18, 0], opacity: [0, 1], delay: stagger(90, { start: 320 }), ease: settle });
      animate(".lift", { translateY: ["9vh", 0], opacity: [0, 1], delay: 180, ease: spring({ bounce: 0, duration: 1300 }) });
      animate(".die", { "--on": [0, 1], delay: stagger(140, { start: 800 }), duration: 900, ease: "outQuad" });

      // The story: scroll pulls the machine apart and walks a request down through it.
      const story = createTimeline({
        defaults: { ease: "inOutQuad", duration: 100 },
        onUpdate: ({ currentTime }) => void (hero.inert = currentTime > 80), // faded links can't be clicked or focused
        autoplay: onScroll({ target: ".story", enter: "top top", leave: "bottom bottom", sync: 0.5 }),
      });
      story
        .add(".hero", { opacity: [1, 0], translateY: [0, "-14vh"], duration: 90, ease: "inQuad" }, 0)
        .add(".object", { translateX: wide ? "19vw" : 0, translateY: wide ? "-9vh" : "-31vh", duration: 160 }, 30)
        .add(".s-models", { translateZ: ["2.4em", "11em"], duration: 160 }, 50)
        .add(".s-gateway", { translateZ: ["4.8em", "21em"], duration: 160 }, 50)
        .add(".s-request", { translateZ: ["6.6em", "31em"], duration: 160 }, 50);

      const slabs = [".s-request", ".s-gateway", ".s-models", ".s-machine"];
      slabs.forEach((slab, i) => {
        const at = 220 + i * 170;
        const caption = `.layers li:nth-child(${i + 1})`;
        const others = slabs.filter((s) => s !== slab).map((s) => `${s} .face`).join(", ");
        story
          .add(caption, { opacity: [0, 1], translateY: [40, 0], duration: 50, ease: "outQuad" }, at)
          .add(`${slab} .face`, { opacity: 1, duration: 40 }, at)
          .add(others, { opacity: 0.22, duration: 40 }, at)
          .add(".beam i", { scaleY: (i + 0.02) / 3, duration: 80 }, at - 20);
        if (i < 3) story.add(caption, { opacity: 0, translateY: -40, duration: 40, ease: "inQuad" }, at + 125);
      });
      story.add(".face", { opacity: 1, duration: 50 }, 860).add({ duration: 60 }, 910);

      // Each later section moves once, when it arrives.
      const arrive = (target: string) => onScroll({ target, enter: "85% top" });
      animate(".chip", { scale: [0, 1], delay: stagger(110), ease: spring({ bounce: 0.15, duration: 900 }), autoplay: arrive(".models ul") });
      animate(".api .code mark", { color: ["#a4a8b5", "#ffc46b"], delay: stagger(160, { start: 350 }), duration: 700, autoplay: arrive(".api .code") });
      animate(svg.createDrawable(".wired path"), { draw: ["0 0", "0 1"], delay: stagger(130), duration: 1100, ease: "inOutQuad", autoplay: arrive(".wired") });
      animate(".wired li", { opacity: [0, 1], translateX: [-14, 0], delay: stagger(130, { start: 500 }), ease: settle, autoplay: arrive(".wired") });
    });
    return () => scope.revert();
  }, []);

  return <div ref={root}>{children}</div>;
}
