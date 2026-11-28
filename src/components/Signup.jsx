import { useFormik } from "formik";
import * as Yup from "yup";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/market";
import { AuthLayout, Field, primaryBtn } from "./AuthLayout";

function Signup() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const formik = useFormik({
    initialValues: { name: "", email: "", password: "" },
    validationSchema: Yup.object({
      name: Yup.string().trim().required("Name is required"),
      email: Yup.string().email("Email is not valid").required("Email is required"),
      password: Yup.string()
        .min(6, "At least 6 characters")
        .matches(/[A-Z]/, "Add at least one uppercase letter")
        .matches(/[^A-Za-z0-9]/, "Add at least one special character")
        .required("Password is required"),
    }),
    onSubmit: async (values, { setSubmitting }) => {
      try {
        await api("/auth/register", { method: "POST", body: JSON.stringify(values) });
        // Log straight in after sign-up.
        const data = await api("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: values.email, password: values.password }),
        });
        login(data.token, { email: values.email, ...data.user });
        toast.success("Account created — you have ₹1,00,000 paper cash");
        navigate("/");
      } catch (e) {
        toast.error(e.message);
      } finally {
        setSubmitting(false);
      }
    },
  });

  return (
    <AuthLayout title="Create your account" subtitle="Start paper trading with ₹1,00,000 virtual cash">
      <form onSubmit={formik.handleSubmit} noValidate>
        <Field formik={formik} name="name" label="Full name" placeholder="Rahul Sharma" autoComplete="name" />
        <Field formik={formik} name="email" label="Email" type="email" placeholder="you@example.com" autoComplete="email" />
        <Field formik={formik} name="password" label="Password" type="password" placeholder="Min 6 chars, 1 uppercase, 1 symbol" autoComplete="new-password" />
        <button type="submit" disabled={formik.isSubmitting} className={`${primaryBtn} mt-2`}>
          {formik.isSubmitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-mute">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-brand hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}

export default Signup;
