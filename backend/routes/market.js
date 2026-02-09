const express = require("express");
const axios = require("axios");

const router = express.Router();

const yahooHeaders = {
  headers: {
    "User-Agent": "Mozilla/5.0",
    "Accept": "application/json",
  },
};

router.get("/indices", async (req, res) => {
  try {
    const niftyRes = await axios.get(
      "https://query1.finance.yahoo.com/v7/finance/quote?symbols=%5ENSEI",
      yahooHeaders
    );

    const bankNiftyRes = await axios.get(
      "https://query1.finance.yahoo.com/v7/finance/quote?symbols=%5ENSEBANK",
      yahooHeaders
    );

    const nifty =
      niftyRes.data.quoteResponse.result[0].regularMarketPrice;
    const bankNifty =
      bankNiftyRes.data.quoteResponse.result[0].regularMarketPrice;

    res.json({ nifty, bankNifty });
  } catch (error) {
    console.error("Yahoo API Error:", error.message);
    res.status(500).json({ message: "Market data error" });
  }
});

module.exports = router;
