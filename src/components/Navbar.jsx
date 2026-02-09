import { useEffect, useState } from "react"
import axios from "axios"
import { Link } from "react-router-dom"

const Navbar = () => {
  const [market, setMarket] = useState({
    nifty: null,
    bankNifty: null,
  })



  return (
    <nav className="fixed top-0 w-full z-50 bg-[#0b0f1a] border-b border-white/10">
      <div className="max-w-7xl mx-auto px-6 py-3 flex justify-between items-center">

        {/* Logo */}
        <Link to="/" className="text-xl font-bold text-white tracking-wide">
          TradeX
        </Link>

        {/* Indices */}
        <div className="hidden md:flex gap-8">
          <IndexCard name="NIFTY 50" price={market.nifty} />
          <IndexCard name="BANK NIFTY" price={market.bankNifty} />
        </div>

        {/* Right */}
        <div className="text-sm text-gray-400">
          Live Market
        </div>
      </div>
    </nav>
  )
}

const IndexCard = ({ name, price }) => (
  <div>
    <p className="text-gray-400 text-xs">{name}</p>
    <p className="text-white font-semibold">
      {price ? price.toLocaleString() : "--"}
    </p>
  </div>
)

export default Navbar
