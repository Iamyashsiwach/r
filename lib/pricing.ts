// What a token costs us on our own GPU farm, and so what we charge for it. No profit, no salaries.
// Every figure is from December 2026 and has its source next to it. Change one, and every price follows.
export const FARM = {
  months: 36, // how long the hardware has to pay for itself
  repairsPerYear: 0.05, // of the hardware price. Our assumption
  hostingPerKilowatt: 327, // a month, power included. encoradvisors.com/data-center-colocation-pricing
  utilisation: 0.4, // work done out of work the GPUs could do. Well-run fleets reach 0.4 to 0.7
  paymentFees: 0.059, // Stripe on a $10 top-up: 2.9% + $0.30
};

// Per GPU, with its share of an 8-GPU server. `speed` is what the trend line gives a model that uses
// 1 billion parameters per token: tokens a second, written, by one busy GPU serving many people at once.
export const MACHINES = {
  // For every model that fits on one card. The card: thundercompute.com/blog/nvidia-rtx-pro-6000-pricing.
  // The $6,000 for the server around it is our assumption: get a quote. Speed: a line fitted through pricing.test.ts.
  small: { name: "NVIDIA RTX PRO 6000", memory: 96, price: 18_744 + 6_000, kilowatts: 0.8, speed: 26_600 },
  // For models that need several GPUs. Split over the cards above they keep only 3% to 9% of their speed,
  // because those have no fast link between them. Server: aliteq.com/b200-price, $496,728. Speed: DeepSeek R1 at
  // inferencex.semianalysis.com, 4,610 tokens a second, half of them written. NVIDIA's own best is about 3 times higher.
  big: { name: "NVIDIA B200", memory: 180, price: 62_091, kilowatts: 1.8, speed: 29_800 },
};
type Machine = (typeof MACHINES)["small"];

/** What one GPU costs. */
export function costOf({ price, kilowatts }: Machine) {
  const [hardware, power, repairs] = [price / FARM.months, kilowatts * FARM.hostingPerKilowatt, (price * FARM.repairsPerYear) / 12];
  const month = hardware + power + repairs;
  return { hardware, power, repairs, month, hour: month / 730.5 };
}

type Sized = { gb: number; active: number; kind: "chat" | "embedding" | "decision" };

const room = (gb: number) => gb * 1.2; // the weights, plus 20% for conversations
export const machineFor = (gb: number) => (room(gb) <= MACHINES.small.memory ? MACHINES.small : MACHINES.big);
/** GPUs needed to hold one copy, in powers of two so that the model splits evenly. */
export const gpusFor = (gb: number) => 2 ** Math.max(0, Math.ceil(Math.log2(room(gb) / machineFor(gb).memory)));

/** Tokens a second one busy GPU writes, never faster than the fastest benchmark. `active` is millions of parameters used per token. */
export const speedFor = ({ gb, active }: Sized) => Math.min(8_990, machineFor(gb).speed / (active / 1000) ** 0.706);

// Up to two significant digits, so rounding never puts a price below cost.
const roundUp = (usd: number) => {
  const step = 10 ** (Math.floor(Math.log10(usd)) - 1);
  return Number((Math.ceil(usd / step - 1e-9) * step).toPrecision(2));
};

/** US dollars per million tokens. */
export function priceOf(model: Sized) {
  const millionsPerHour = (speedFor(model) * 3600 * FARM.utilisation) / 1e6;
  const cost = costOf(machineFor(model.gb)).hour / millionsPerHour / (1 - FARM.paymentFees);
  // The benchmarks read about as many tokens as they write. Reading is cheaper, so it carries a fifth of the cost.
  return { in: roundUp(cost * 0.2), out: model.kind === "embedding" ? 0 : roundUp(cost * 0.8) };
}
