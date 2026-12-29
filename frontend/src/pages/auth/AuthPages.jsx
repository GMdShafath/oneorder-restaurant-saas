import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useAuth, homeFor } from '../../store/auth';
import { Alert, Button, Input, useForm } from '../../components/ui';
import { toast } from '../../store/ui';

const Shell = ({ title, subtitle, wide, children }) => (
  <div className="hero min-h-[calc(100vh-57px)] px-4 py-16">
    <div className={`relative mx-auto ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
      <div className="text-center">
        <p className="pill mx-auto">OneOrder for restaurants</p>
        <h1 className="mt-5 text-4xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-3 text-slate-300">{subtitle}</p>}
      </div>
      <div className="card !shadow-raised mt-8 p-7 text-ink">{children}</div>
      <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-400">
        {['One order queue', 'Kitchen display', 'Menu and stock'].map((line) => (
          <li key={line} className="flex items-center gap-1.5"><Check className="size-4 text-emerald-400" />{line}</li>
        ))}
      </ul>
    </div>
  </div>
);

function useSubmit(fn) {
  const [state, setState] = useState({ busy: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '' });
    try {
      await fn();
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: errorMessage(err) });
    }
  };
  return [submit, state];
}

const link = 'font-medium text-brand-700 hover:underline';

export function Login() {
  const { user, setSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, bind] = useForm({ email: location.state?.email || '', password: '' });
  const [submit, { busy, error }] = useSubmit(async () => {
    try {
      const { data } = await api.post('/auth/login', values);
      setSession(data);
      navigate(location.state?.from || homeFor(data.user), { replace: true });
    } catch (e) {
      if (e.response?.data?.error?.code !== 'EMAIL_UNVERIFIED') throw e;
      await api.post('/auth/resend-code', { email: values.email });
      navigate('/verify-email', { state: { email: values.email } });
    }
  });
  if (user) return <Navigate to={homeFor(user)} replace />;
  return (
    <Shell title="Sign in" subtitle="Welcome back to OneOrder.">
      <form className="space-y-4" onSubmit={submit}>
        {error && <Alert tone="red">{error}</Alert>}
        <Input label="Email" type="email" autoComplete="email" required {...bind('email')} />
        <Input label="Password" type="password" autoComplete="current-password" required {...bind('password')} />
        <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
        <p className="flex justify-between text-sm"><Link className={link} to="/forgot-password">Forgot password?</Link><Link className={link} to="/register">Create account</Link></p>
      </form>
    </Shell>
  );
}

const FIELDS = [
  ['restaurantName', 'Restaurant name'], ['ownerName', 'Owner name'], ['email', 'Email', { type: 'email', autoComplete: 'email' }],
  ['mobile', 'Mobile number', { type: 'tel', pattern: '\\+?\\d{10,15}' }],
  ['password', 'Password', { type: 'password', minLength: 10, autoComplete: 'new-password', hint: 'At least 10 characters with letters and numbers' }],
  ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code', { pattern: '\\d{6}', inputMode: 'numeric' }],
  ['gstNumber', 'GST number (optional)', { required: false }], ['fssaiNumber', 'FSSAI licence number (if applicable)', { required: false }],
  ['outletCount', 'Number of outlets', { type: 'number', min: 1 }],
];

export function Register() {
  const navigate = useNavigate();
  const [values, bind] = useForm({ outletCount: 1 });
  const [submit, { busy, error }] = useSubmit(async () => {
    await api.post('/auth/register', values);
    navigate('/verify-email', { state: { email: values.email } });
  });
  return (
    <Shell wide title="Register your restaurant" subtitle="Free trial, no card needed. Add your logo and photos after signing in.">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
        {error && <Alert tone="red" className="sm:col-span-2">{error}</Alert>}
        {FIELDS.map(([name, label, props = {}]) => <Input key={name} label={label} required {...props} {...bind(name)} />)}
        <Button type="submit" size="lg" className="sm:col-span-2" loading={busy}>Create account</Button>
        <p className="text-center text-sm sm:col-span-2">Already registered? <Link className={link} to="/login">Sign in</Link></p>
      </form>
    </Shell>
  );
}

export function VerifyEmail() {
  const navigate = useNavigate();
  const location = useLocation();
  const [values, bind] = useForm({ email: location.state?.email || '', code: '' });
  const [submit, { busy, error }] = useSubmit(async () => {
    const { data } = await api.post('/auth/verify-email', values);
    toast(data.message);
    navigate('/login', { state: { email: values.email } });
  });
  const resend = async () => {
    try { toast((await api.post('/auth/resend-code', { email: values.email })).data.message); } catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <Shell title="Verify your email" subtitle="Enter the 6 digit code we sent you.">
      <form className="space-y-4" onSubmit={submit}>
        {error && <Alert tone="red">{error}</Alert>}
        <Input label="Email" type="email" required {...bind('email')} />
        <Input label="Code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required {...bind('code')} />
        <Button type="submit" className="w-full" loading={busy}>Verify</Button>
        <button type="button" className={`${link} text-sm`} onClick={resend}>Send a new code</button>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const [values, bind] = useForm({ email: '', code: '', password: '' });
  const [submit, { busy, error }] = useSubmit(async () => {
    if (!sent) {
      toast((await api.post('/auth/forgot-password', { email: values.email })).data.message);
      setSent(true);
    } else {
      toast((await api.post('/auth/reset-password', values)).data.message);
      navigate('/login', { state: { email: values.email } });
    }
  });
  return (
    <Shell title="Reset your password">
      <form className="space-y-4" onSubmit={submit}>
        {error && <Alert tone="red">{error}</Alert>}
        <Input label="Email" type="email" required disabled={sent} {...bind('email')} />
        {sent && <Input label="Code from email" inputMode="numeric" maxLength={6} required {...bind('code')} />}
        {sent && <Input label="New password" type="password" minLength={10} autoComplete="new-password" required {...bind('password')} />}
        <Button type="submit" className="w-full" loading={busy}>{sent ? 'Set new password' : 'Email me a code'}</Button>
      </form>
    </Shell>
  );
}
