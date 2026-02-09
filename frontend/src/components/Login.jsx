import React, { useContext, useEffect } from "react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";

const Login = () => {
    const { setIsLogedIn, loginuserdata, setLoginuserdata } =
        useContext(AuthContext);

    const navigate = useNavigate();

    const formik = useFormik({
        initialValues: {
            email: "",
            password: "",
        },

        validationSchema: Yup.object({
            email: Yup.string()
                .email("Email is not valid")
                .required("Email is required"),

            password: Yup.string()
                .min(3, "Password must be at least 3 characters")
                .required("Password is required"),
        }),

        onSubmit: async (values, { setSubmitting }) => {
            try {
                const res = await fetch("http://localhost:5000/api/auth/login", {
                    method: "POST", // ✅ MUST BE POST
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(values), // ✅ send email & password
                });

                // 🚨 Handle non-JSON error safely
                if (!res.ok) {
                    const text = await res.text();
                    console.error("Server error:", text);
                    alert("Login API not working");
                    return;
                }

                const data = await res.json();

                alert("Login success ✅");

                localStorage.setItem("token", data.token);
                localStorage.setItem("userdata", JSON.stringify(data.user));

                navigate("/product");
            } catch (error) {
                console.error("Fetch error:", error);
            } finally {
                setSubmitting(false);
            }
        }

    });

    useEffect(() => {
        console.log("Logged in user:", loginuserdata);
    }, [loginuserdata]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100">
            <form
                onSubmit={formik.handleSubmit}
                className="bg-white p-8 rounded-xl shadow-lg w-full max-w-md"
            >
                <h2 className="text-2xl font-bold text-center mb-6">Login</h2>

                {/* Email */}
                <div className="mb-4">
                    <input
                        type="email"
                        name="email"
                        placeholder="Enter email"
                        value={formik.values.email}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {formik.touched.email && formik.errors.email && (
                        <p className="text-red-500 text-sm mt-1">
                            {formik.errors.email}
                        </p>
                    )}
                </div>

                {/* Password */}
                <div className="mb-6">
                    <input
                        type="password"
                        name="password"
                        placeholder="Enter password"
                        value={formik.values.password}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {formik.touched.password && formik.errors.password && (
                        <p className="text-red-500 text-sm mt-1">
                            {formik.errors.password}
                        </p>
                    )}
                </div>

                {/* Button */}
                <button
                    type="submit"
                    disabled={formik.isSubmitting}
                    className="w-full bg-blue-600 text-white py-2 rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                    {formik.isSubmitting ? "Logging in..." : "Login"}
                </button>

                <p className="text-center mt-3">
                    Don’t have an account?{" "}
                    <button
                        type="button"
                        onClick={() => navigate("/signup")}
                        className="text-blue-500 hover:underline"
                    >
                        Signup
                    </button>
                </p>
            </form>
        </div>
    );
};

export default Login;
