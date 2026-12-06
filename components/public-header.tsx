'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { TrackzyLogo } from '@/components/trackzy-logo'
const links = [['/','Home'],['/visit-management','Services'],['/excel-converter','Excel Converter'],['/pricing','Pricing'],['/about','About'],['/features','Features']]
export default function PublicHeader(){
 const path=usePathname()
 const [open,setOpen]=useState(false)
 return <header className="landing-header public-header"><div className="landing-header-inner">
 <Link href="/" className="brand" aria-label="TrackzySoft Home" onClick={()=>setOpen(false)}><TrackzyLogo variant="wordmark" height={32}/></Link>
 <nav id="public-navigation" className={`landing-nav public-nav ${open?'public-nav-open':''}`} aria-label="Main navigation">{links.map(([href,label])=><Link key={href} href={href} prefetch={href==='/pricing'?true:undefined} aria-current={path===href?'page':undefined} onClick={()=>setOpen(false)}>{label}</Link>)}</nav>
 <div className="landing-header-actions"><Link href="/sign-in" className="primary-button landing-cta-btn">Sign in / Sign up</Link><button type="button" className="public-menu-toggle map-button" aria-label={open?'Close menu':'Open menu'} aria-expanded={open} aria-controls="public-navigation" onClick={()=>setOpen(!open)}><span className="material-symbols-outlined" aria-hidden="true">{open?'close':'menu'}</span></button></div>
 </div></header>
}
