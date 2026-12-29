import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Bell, Boxes, Building2, Check, ChefHat, ChevronDown, Clock, Mail, Plug, ShieldCheck, Store, UtensilsCrossed } from 'lucide-react';
import { api } from '../../lib/api';
import { Button, Input, Field, Load, useAction, useForm, useGet, Badge, Platform } from '../../components/ui';
import { inr, PLATFORMS } from '../../lib/format';

const FEATURES = [
  [Store, 'One order screen', 'Orders from every connected channel in a single queue with clear status and history.'],
  [ChefHat, 'Kitchen display', 'Large, touch-friendly tickets with preparation timers for tablets and wall screens.'],
  [Bell, 'Instant alerts', 'Sound, browser and in-app notifications when an order arrives.'],
  [UtensilsCrossed, 'Menu control', 'Categories, variants, add-ons and one-tap out-of-stock, per branch.'],
  [Boxes, 'Inventory', 'Recipes deduct stock on acceptance, with low-stock warnings and full history.'],
  [BarChart3, 'Honest analytics', 'Gross value, commission, refunds and payouts shown separately. CSV and PDF export.'],
  [Building2, 'Multiple branches', 'Each outlet has its own menu, staff, platform IDs and reports.'],
  [ShieldCheck, 'Secure by design', 'Role-based access, encrypted credentials and strict separation between restaurants.'],
];

const CHANNELS = [
  ['website', 'Available', 'Send orders from your website with our signed webhook API. Status updates are sent back to you.'],
  ['swiggy', 'Partner access required', 'Demo mode available. Live ordering needs Swiggy or an authorised partner to approve access.'],
  ['zomato', 'Partner access required', 'Demo mode available. Live ordering needs Zomato or an authorised partner to approve access.'],
  ['magicpin', 'Partner access required', 'Demo mode available. Live ordering needs Magicpin or an authorised partner to approve access.'],
];

const STEPS = [
  ['Register your restaurant', 'Verify your email, then add your profile, branches and FSSAI details.'],
  ['Build your menu', 'Add categories, dishes, variants and recipes.'],
  ['Connect your channels', 'Try demo mode at once. Connect your own website with a signed webhook after approval.'],
  ['Take orders', 'Accept, prepare and complete orders while the kitchen follows on its own screen.'],
];

const FAQ = [
  ['Can I receive live Swiggy, Zomato or Magicpin orders?', 'Only once the platform, or an authorised partner, approves access for your restaurant. Until then those channels run in clearly labelled demo mode.'],
  ['Do I need special hardware?', 'No. OneOrder runs in a web browser on a computer, tablet or phone. A tablet or wall screen works well in the kitchen.'],
  ['Will my plan renew automatically?', 'No. You pay per period and nothing is charged without you choosing to pay.'],
  ['Can my staff have their own logins?', 'Yes. Managers handle orders and availability, and kitchen staff see only the kitchen screen. The number of accounts depends on your plan.'],
];

const cta = 'inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold transition';

const Eyebrow = ({ children }) => <p className="text-sm font-semibold text-brand-600">{children}</p>;

const Heading = ({ eyebrow, title, lead }) => (
  <div className="mx-auto max-w-2xl text-center">
    <Eyebrow>{eyebrow}</Eyebrow>
    <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{title}</h2>
    {lead && <p className="mt-4 text-slate-600">{lead}</p>}
  </div>
);

const Band = ({ tone = '', children }) => <div className={tone}><div className="mx-auto max-w-6xl px-4 py-20">{children}</div></div>;

const Page = ({ eyebrow, title, lead, children }) => (
  <>
    <div className="hero">
      <div className="mx-auto max-w-3xl px-4 pt-20 pb-28 text-center">
        <p className="pill mx-auto">{eyebrow}</p>
        <h1 className="mt-6 text-4xl leading-[1.08] font-semibold tracking-tight sm:text-6xl">{title}</h1>
        {lead && <p className="mx-auto mt-6 max-w-xl text-lg text-slate-300">{lead}</p>}
      </div>
    </div>
    <div className="relative mx-auto -mt-16 max-w-6xl px-4 pb-4">{children}</div>
  </>
);

const FeatureGrid = () => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {FEATURES.map(([Icon, name, text]) => (
      <div key={name} className="card p-6 transition hover:-translate-y-0.5 hover:shadow-raised">
        <span className="inline-flex rounded-lg bg-brand-50 p-2.5 text-brand-700"><Icon className="size-5" /></span>
        <h3 className="mt-4 font-semibold">{name}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
      </div>
    ))}
  </div>
);

const Channels = () => (
  <div className="grid gap-4 md:grid-cols-2">
    {CHANNELS.map(([id, state, text]) => (
      <div key={id} className="card flex gap-4 p-6">
        <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white ${PLATFORMS[id].color}`}>{PLATFORMS[id].label[0]}</span>
        <div>
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{PLATFORMS[id].label}</h3><Badge tone={id === 'website' ? 'green' : 'amber'}>{state}</Badge></div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
        </div>
      </div>
    ))}
  </div>
);

const Steps = () => (
  <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {STEPS.map(([name, text], i) => (
      <li key={name} className="card p-6">
        <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{i + 1}</span>
        <h3 className="mt-4 font-semibold">{name}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
      </li>
    ))}
  </ol>
);

const BOARD = [
  ['website', '#A41C', 'Paneer Butter Masala × 2, Butter Naan × 4', '₹660', 'new', '1 min'],
  ['swiggy', '#9F02', 'Chicken Biryani × 1', '₹280', 'preparing', '8 min'],
  ['zomato', '#77B5', 'Masala Dosa × 3', '₹360', 'ready', '14 min'],
  ['magicpin', '#5D19', 'Veg Fried Rice × 2', '₹360', 'accepted', '4 min'],
];

const Window = ({ label, children }) => (
  <div className="overflow-hidden rounded-2xl bg-white text-left text-ink shadow-raised">
    <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
      {[0, 1, 2].map((n) => <span key={n} className="size-2.5 rounded-full bg-slate-300" />)}
      <span className="ml-3 text-xs font-medium text-slate-500">{label}</span>
    </div>
    {children}
  </div>
);

const BoardPreview = () => (
  <figure className="relative mx-auto mt-16 max-w-4xl">
    <Window label="Orders">
      <ul className="divide-y divide-slate-100">
        {BOARD.map(([platform, id, items, total, status, age]) => (
          <li key={id} className="flex items-center gap-4 px-5 py-3.5">
            <div className="w-16 shrink-0"><p className="text-sm font-semibold">{id}</p><p className="text-xs text-slate-500">{age}</p></div>
            <div className="min-w-0 flex-1"><Platform id={platform} /><p className="truncate text-xs text-slate-500">{items}</p></div>
            <p className="hidden text-sm font-semibold tabular-nums sm:block">{total}</p>
            <div className="w-24 text-right"><Badge status={status} /></div>
          </li>
        ))}
      </ul>
    </Window>
    <figcaption className="mt-3 text-center text-xs text-slate-400">Illustration with sample orders.</figcaption>
  </figure>
);

const KitchenMock = () => (
  <Window label="Kitchen display">
    <div className="grid gap-3 bg-slate-100 p-4 sm:grid-cols-2">
      {[['#9F02', 'swiggy', '8 min', 'border-t-amber-500', ['1 Chicken Biryani', '2 Butter Naan'], 'Mark ready'], ['#A41C', 'website', '1 min', 'border-t-violet-500', ['2 Paneer Butter Masala', '1 Veg Fried Rice'], 'Start preparing']].map(([id, p, time, edge, items, action]) => (
        <div key={id} className={`rounded-xl border-t-4 bg-white p-4 shadow-card ${edge}`}>
          <div className="flex items-center justify-between"><b className="text-lg">{id}</b><span className="flex items-center gap-1 text-sm font-semibold text-slate-600"><Clock className="size-3.5" />{time}</span></div>
          <Platform id={p} />
          <ul className="my-3 space-y-1 border-y border-slate-100 py-3 text-sm">{items.map((i) => <li key={i}>{i}</li>)}</ul>
          <span className="inline-block rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white">{action}</span>
        </div>
      ))}
    </div>
  </Window>
);

const MoneyMock = () => (
  <Window label="Analytics · sample figures">
    <div className="space-y-4 p-5">
      {[['Gross order value', '₹48,200', 'w-full', 'bg-brand-600'], ['Platform commission', '₹7,900', 'w-[16%]', 'bg-amber-500'], ['Refunds', '₹650', 'w-[3%]', 'bg-red-500'], ['Estimated revenue', '₹39,650', 'w-[82%]', 'bg-emerald-600']].map(([label, value, width, color]) => (
        <div key={label}>
          <div className="flex justify-between text-sm"><span className="text-slate-600">{label}</span><b className="tabular-nums">{value}</b></div>
          <div className="mt-1.5 h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${width} ${color}`} /></div>
        </div>
      ))}
    </div>
  </Window>
);

const Showcase = ({ eyebrow, title, text, points, flip, children }) => (
  <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
    <div className={flip ? 'lg:order-2' : ''}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-2 text-3xl font-semibold">{title}</h2>
      <p className="mt-4 text-slate-600">{text}</p>
      <ul className="mt-6 space-y-3">
        {points.map((p) => <li key={p} className="flex gap-3 text-sm"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check className="size-3" /></span>{p}</li>)}
      </ul>
    </div>
    <div aria-hidden="true">{children}</div>
  </div>
);

function PlanCards({ plans, full }) {
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {plans.map((p) => {
        const popular = p.code === 'standard';
        return (
          <div key={p.id} className={`card relative flex flex-col p-7 ${popular ? '!shadow-raised ring-2 ring-brand-600' : ''}`}>
            {popular && <span className="absolute top-5 right-5 rounded-full bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white">Recommended</span>}
            <h3 className="font-semibold">{p.name}</h3>
            <p className="mt-3"><span className="text-4xl font-semibold tracking-tight">{inr(p.price_monthly).replace('.00', '')}</span><span className="text-slate-500"> / month</span></p>
            <p className="mt-1 text-sm text-slate-500">or {inr(p.price_annual).replace('.00', '')} a year</p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm">
              {[`${p.max_branches} branch${p.max_branches > 1 ? 'es' : ''}`, `${p.max_staff} staff accounts`, `${p.trial_days}-day free trial`, ...(full ? ['Orders, kitchen, menu and inventory', 'Analytics and exports'] : [])].map((f) => (
                <li key={f} className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-600" />{f}</li>
              ))}
            </ul>
            <Link to="/register" className={`${cta} mt-7 ${popular ? 'bg-brand-600 text-white hover:bg-brand-700' : 'ring-1 ring-slate-200 ring-inset hover:bg-slate-50'}`}>Get started</Link>
          </div>
        );
      })}
    </div>
  );
}

const Faq = () => (
  <div className="mx-auto mt-10 max-w-3xl divide-y divide-slate-200 border-y border-slate-200">
    {FAQ.map(([q, a]) => (
      <details key={q} className="group py-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">{q}<ChevronDown className="size-4 shrink-0 text-slate-400 transition group-open:rotate-180" /></summary>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{a}</p>
      </details>
    ))}
  </div>
);

const CallToAction = () => (
  <div className="mx-auto max-w-6xl px-4 py-20">
    <div className="relative overflow-hidden rounded-3xl bg-ink px-6 py-14 text-center text-white">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(40rem_20rem_at_50%_120%,rgb(91_91_240/.6),transparent)]" />
      <div className="relative">
        <h2 className="text-3xl font-semibold">Put every order on one screen</h2>
        <p className="mt-3 text-slate-300">14-day free trial. No card needed.</p>
        <Link to="/register" className={`${cta} mt-7 bg-white text-ink hover:bg-slate-100`}>Create your account<ArrowRight className="size-4" /></Link>
      </div>
    </div>
  </div>
);

export function Home() {
  const plans = useGet('/public/plans');
  return (
    <>
      <div className="relative overflow-hidden bg-ink text-white">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(60rem_30rem_at_50%_-10%,rgb(91_91_240/.45),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 pt-20 pb-12 text-center">
          <p className="mx-auto w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-200 ring-1 ring-white/15">Order management for Indian restaurants</p>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight sm:text-6xl">Every order.<br />One dashboard.</h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-slate-300">Bring your own website and delivery platform orders into one place, for your counter and your kitchen.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register" className={`${cta} bg-white text-ink hover:bg-slate-100`}>Start free trial<ArrowRight className="size-4" /></Link>
            <Link to="/how-it-works" className={`${cta} text-white ring-1 ring-white/25 hover:bg-white/10`}>See how it works</Link>
          </div>
          <p className="mt-4 text-sm text-slate-400">Marketplace connections depend on partner approval by each platform.</p>
          <BoardPreview />
        </div>
      </div>

      <div className="border-b border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-4 py-6">
          <p className="text-sm text-slate-500">Built to bring together</p>
          {CHANNELS.map(([id]) => <Platform key={id} id={id} />)}
        </div>
      </div>

      <Band>
        <div className="space-y-24">
          <Showcase eyebrow="In the kitchen" title="Tickets your cooks can read at a glance" text="Each order appears as a large ticket with its items, notes and a running timer."
            points={['Separate columns for waiting, cooking and ready', 'Late orders are highlighted', 'Full-screen mode for a wall display']}><KitchenMock /></Showcase>
          <Showcase flip eyebrow="In the back office" title="Know what you actually earn" text="Order value is not what reaches your bank. OneOrder keeps each deduction on its own line."
            points={['Commission and refunds shown separately', 'Estimates are labelled as estimates', 'Export to CSV or PDF for your accountant']}><MoneyMock /></Showcase>
        </div>
      </Band>

      <Band tone="bg-canvas">
        <Heading eyebrow="Features" title="Run the whole service from one place" lead="Front counter, kitchen and back office work from the same live data." />
        <div className="mt-12"><FeatureGrid /></div>
      </Band>

      <Band>
        <Heading eyebrow="Getting started" title="Four steps to your first order" />
        <div className="mt-12"><Steps /></div>
      </Band>

      {plans.data && (
        <Band tone="bg-canvas">
          <Heading eyebrow="Pricing" title="Simple plans in rupees" lead="Start with a free trial. Change or cancel at any time." />
          <div className="mt-12"><PlanCards plans={plans.data.plans} /></div>
        </Band>
      )}

      <Band>
        <Heading eyebrow="Questions" title="Good to know before you start" />
        <Faq />
      </Band>
      <CallToAction />
    </>
  );
}

export const Features = () => (
  <>
    <Page eyebrow="Features" title="Everything a busy service needs" lead="What you get in every plan."><FeatureGrid /></Page>
    <CallToAction />
  </>
);

export const HowItWorks = () => (
  <>
    <Page eyebrow="How it works" title="From sign-up to your first order" lead="You can try the whole flow with demo orders before connecting a live channel."><Steps /><Faq /></Page>
    <CallToAction />
  </>
);

export const Integrations = () => (
  <>
    <Page eyebrow="Integrations" title="Your channels, officially connected" lead="We use only official APIs and authorised partners. We never scrape platforms or ask for your platform passwords."><Channels /></Page>
    <CallToAction />
  </>
);

export const About = () => (
  <>
    <Page eyebrow="About" title="One calm, reliable screen" lead="Restaurants juggle several tablets, phones and spreadsheets to run delivery. OneOrder exists to replace that.">
      <div className="grid gap-4 md:grid-cols-3">
        {[[ShieldCheck, 'Demo is always labelled', 'Sample orders are never presented as real platform orders.'], [Plug, 'Confirmed, not assumed', 'A new status appears only after the platform confirms it.'], [BarChart3, 'Estimates stay estimates', 'Your reported earnings are kept separate from what we calculate.']].map(([Icon, name, text]) => (
          <div key={name} className="card p-6"><Icon className="size-6 text-brand-600" /><h3 className="mt-4 font-semibold">{name}</h3><p className="mt-1.5 text-sm text-slate-600">{text}</p></div>
        ))}
      </div>
    </Page>
    <CallToAction />
  </>
);

export function Pricing() {
  const query = useGet('/public/plans');
  return (
    <>
      <Page eyebrow="Pricing" title="Simple plans in rupees" lead="Start with a free trial. Change or cancel your plan at any time.">
        <Load query={query}>{({ plans }) => <PlanCards plans={plans} full />}</Load>
        <Faq />
      </Page>
      <CallToAction />
    </>
  );
}

export function Contact() {
  const empty = { name: '', email: '', subject: '', message: '' };
  const [values, bind, setValues] = useForm(empty);
  const send = useAction(() => api.post('/public/contact', values), { onSuccess: () => setValues(empty) });
  const support = useGet('/public/settings');
  return (
    <Page eyebrow="Contact" title="Talk to us" lead="Send us a message and we will reply by email.">
      <div className="mx-auto max-w-xl">
        {support.data?.supportEmail && <p className="mb-4 flex items-center justify-center gap-2 text-sm text-slate-600"><Mail className="size-4" /><a className="font-medium text-brand-700" href={`mailto:${support.data.supportEmail}`}>{support.data.supportEmail}</a></p>}
        <form className="card space-y-4 p-7" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" required {...bind('name')} />
            <Input label="Email" type="email" required {...bind('email')} />
          </div>
          <Input label="Subject" required {...bind('subject')} />
          <Field label="Message"><textarea className="input" rows={6} required maxLength={5000} {...bind('message')} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={send.isPending}>Send message</Button>
        </form>
      </div>
    </Page>
  );
}
