// const mongoose = require("mongoose");

// const userSchema = new mongoose.Schema({
//   name: String,
//   email: { type: String, unique: true },
//   password: String,
//   balance: { type: Number, default: 100000 }
// });

// module.exports = mongoose.model("User", userSchema);

const mongoose = require("mongoose")

const userSchema = new mongoose.Schema({
    name : String,
    email : {type : String, unique:true},
    password : String,
    balance : {type : Number, default: 100000}
});

module.exports = mongoose.model("User", userSchema)