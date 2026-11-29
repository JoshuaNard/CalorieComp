import { Heart } from 'lucide-react'
import './Brand.css'

function Brand() {
  return <a className="brand" href="#"><span className="brand-mark"><Heart size={18} fill="currentColor"/></span><span>calorie<span className="brand-light">comp</span></span></a>
}

export default Brand
