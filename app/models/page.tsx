import type { Metadata } from "next";
import Link from "next/link";
import { Dollar } from "@/components/dollar";
import { NAME, PROMO } from "@/lib/catalog";
import { day, usd } from "@/lib/format";
import { MODELS } from "@/lib/models";
import { costOf, FARM, MACHINES, speedFor } from "@/lib/pricing";
import { Catalogue, type Family } from "./catalogue";
import "./models.css";

const free = day(PROMO.until);
export const metadata: Metadata = {
  title: "Models and prices",
  description: `${MODELS.length} open-source models with their price per million tokens. Free until ${free}, then what each one costs us to run.`,
};

const families: Family[] = Object.entries(Object.groupBy(MODELS, (m) => m.family)).map(([name, sizes]) => ({
  name,
  about: sizes![0].about,
  source: sizes![0].repo ? `https://huggingface.co/${sizes![0].repo}` : `https://ollama.com/library/${name}`,
  models: sizes!.map(({ id, kind, params, licence, price, vision, tools }) => ({ id, kind, params, licence, price, vision, tools })),
}));

// Cents out of each dollar. The biggest part takes the rounding, so they add up to 100.
const [small, big] = [costOf(MACHINES.small), costOf(MACHINES.big)];
const share = (monthly: number) => Math.round((monthly / small.month) * (1 - FARM.paymentFees) * 100);
const [power, repairs, fees] = [share(small.power), share(small.repairs), Math.round(FARM.paymentFees * 100)];
const dollar = [
  { label: "Paying off the GPUs", cents: 100 - power - repairs - fees },
  { label: "Power and rack space", cents: power },
  { label: "Repairs and spares", cents: repairs },
  { label: "Card payment fees", cents: fees },
  { label: "Profit", cents: 0 },
];

const whole = (n: number) => `$${Math.round(n).toLocaleString("en")}`;
const example = MODELS.find((m) => m.id === "llama3.3:70b")!;
const speed = speedFor(example);

export default function Models() {
  return (
    <>
      <header className="bar">
        <Link href="/" className="brand">{NAME}</Link>
        <nav aria-label="Sections">
          <a href="#list">Models</a>
          <a href="#costs">Costs</a>
          <a href="#licences">Licences</a>
        </nav>
        <Link href="/console" className="button small">Console</Link>
      </header>

      <main className="catalogue">
        <section className="intro">
          <h1>{MODELS.length} open models. Free until {new Date(PROMO.until).toLocaleDateString("en", { month: "long", timeZone: "UTC" })}.</h1>
          <p className="muted">The code <code>{PROMO.code}</code> is already on your account and takes the whole bill off until {free}. After that you pay what a model costs us to run, and nothing on top.</p>
        </section>

        <Catalogue families={families} />

        <section id="costs">
          <h2>Where a dollar goes</h2>
          <p className="muted">Prices cover the machines and nothing else. No profit, and no salaries either.</p>
          <Dollar parts={dollar} />

          <h3>The sums</h3>
          <p className="muted">Models that fit on one card run on the {MACHINES.small.name}. Bigger ones are split over several {MACHINES.big.name}s, which have a fast link between them.</p>
          <table className="sums">
            <thead><tr><td /><th scope="col">{MACHINES.small.name}</th><th scope="col">{MACHINES.big.name}</th></tr></thead>
            <tbody>
              <tr><th scope="row">One GPU and its share of a server</th><td>{whole(MACHINES.small.price)}</td><td>{whole(MACHINES.big.price)}</td></tr>
              <tr><th scope="row">Paying that off over {FARM.months} months</th><td>{whole(small.hardware)}</td><td>{whole(big.hardware)}</td></tr>
              <tr><th scope="row">Power and rack space, ${FARM.hostingPerKilowatt} per kW</th><td>{whole(small.power)}</td><td>{whole(big.power)}</td></tr>
              <tr><th scope="row">Repairs and spares, {FARM.repairsPerYear * 100}% of the price a year</th><td>{whole(small.repairs)}</td><td>{whole(big.repairs)}</td></tr>
              <tr className="total"><th scope="row">Cost a month</th><td>{whole(small.month)}</td><td>{whole(big.month)}</td></tr>
              <tr className="total"><th scope="row">Cost an hour</th><td>{usd(small.hour)}</td><td>{usd(big.hour)}</td></tr>
            </tbody>
          </table>
          <p>From there to a price, with <code>{example.id}</code> as the example: a busy GPU writes about {Math.round(speed / 10) * 10} tokens a second, across everyone using it. We count on GPUs being {FARM.utilisation * 100}% busy, because quiet hours have to be paid for too. That makes {((speed * 3600 * FARM.utilisation) / 1e6).toFixed(1)} million tokens an hour, and about as many read. Covering the hour and the card fees takes {usd(example.price.in)} per million tokens in and {usd(example.price.out)} per million out.</p>
          <p className="muted">These are estimates. Speeds come from public benchmarks until we can measure our own, and they are least certain for the biggest models.</p>
        </section>

        <section id="licences">
          <h2>Licences</h2>
          <p>Every model keeps its maker&rsquo;s licence, and calling it means you accept those terms. Each entry links to them. Open models that forbid commercial hosting, or that need a separate deal with the maker, aren&rsquo;t in the list.</p>
          <p>Built with Llama. Llama models are licensed under the Llama Community License, Copyright © Meta Platforms, Inc. All Rights Reserved. Gemma is provided under and subject to the Gemma Terms of Use found at <a href="https://ai.google.dev/gemma/terms">ai.google.dev/gemma/terms</a>.</p>
          <p className="muted">Descriptions come from the Ollama library.</p>
        </section>
      </main>
    </>
  );
}
