import { useFormik } from "formik";
import React from "react";
import * as Yup from "yup";
import { ToastContainer, toast } from "react-toastify";
function Singin() {
  const formik = useFormik({
    initialValues: {
      username: "",
      email: "",
      password: "",
    },
    validationSchema: Yup.object({
      username:Yup.string()
      .required("user name required"),
      email: Yup.string()
        .email("email is not valid")
        .required("email is required"),
      password: Yup.string()
        .min(3, "password length minimum 3")
        .max(6, "your password is too long")
        .matches(/[A-Z]/, "One upper case is needed")
        .matches(/[@,$,&]/, "One special character is needed")
        .required("password is required"),
    }),
    onSubmit: (values) => {
      fetch("http://localhost:5000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-type": "application/json",
        },
        body: JSON.stringify(values),
      })
        .then((res) => res.json())
        .then((data) => console.log(data));
      toast.success("sign up successfull ");
    },
  });
  return (
    <>
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <form
          onSubmit={formik.handleSubmit}
          className="bg-white p-8 rounded-xl shadow-lg w-full max-w-md"
        >
          <h1 className="text-2xl font-bold text-center mb-6">Sign Up</h1>
          <div className="mb-4">
            {/*username*/}
            <input type="text" 
            name="username"
            placeholder="Enter name"
            value={formik.values.username}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {formik.touched.username && formik.errors.username &&(
                <p className="text-red-500 text-sm mt-1">
                    {formik.errors.username}
                </p>
            )}
          </div>
           {/* Email */}
        <div className="mb-4">
          <input
            type="email"
            name="email"
            placeholder="Enter email"
            value={formik.values.email}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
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
            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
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
          className="w-full bg-blue-600 text-white py-2 rounded-lg font-semibold hover:bg-blue-700 transition duration-300"
        >
          Sign Up
        </button>
        </form>
      </div>
      <ToastContainer autoClose={2000} />
    </>
  );
}

export default Singin;