import { useFormik } from "formik";
import * as Yup from "yup";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/market";
import { AuthLayout, Field, primaryBtn } from "./AuthLayout";

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const formik = useFormik({
    initialValues: { email: "", password: "" },
    validationSchema: Yup.object({
      email: Yup.string().email("Email is not valid").required("Email is required"),
      password: Yup.string().required("Password is required"),
    }),
    onSubmit: async (values, { setSubmitting }) => {
      try {
        const data = await api("/auth/login", { method: "POST", body: JSON.stringify(values) });
        login(data.token, { email: values.email, ...data.user });
        toast.success(`Welcome back, ${data.user.name}`);
        navigate("/");
      } catch (e) {
        toast.error(e.message);
      } finally {
        setSubmitting(false);
      }
    },
  });

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to trade with live market prices">
      <form onSubmit={formik.handleSubmit} noValidate>
        <Field formik={formik} name="email" label="Email" type="email" placeholder="you@example.com" autoComplete="email" />
        <Field formik={formik} name="password" label="Password" type="password" placeholder="••••••••" autoComplete="current-password" />
        <button type="submit" disabled={formik.isSubmitting} className={`${primaryBtn} mt-2`}>
          {formik.isSubmitting ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-mute">
        Don't have an account?{" "}
        <Link to="/signup" className="font-semibold text-brand hover:underline">
          Sign up
        </Link>
      </p>
    </AuthLayout>
  );
};

export default Login;
