export default async function Login({searchParams}:{searchParams:Promise<{error?:string;return_to?:string}>}){
  const {error,return_to}=await searchParams;
  return <main className="login-card" style={{maxWidth:420,margin:'12vh auto',padding:32}}>
    <h1 style={{fontSize:26,marginBottom:12}}>Nifty Lens sign in</h1>
    <p style={{color:'#667085',marginBottom:24}}>Enter your owner password to open the private research terminal.</p>
    <form method="post" action="/api/owner-login" style={{display:'grid',gap:14}}>
      <input type="hidden" name="return_to" value={return_to?.startsWith('/')&&!return_to.startsWith('//')?return_to:'/'} />
      <label style={{display:'grid',gap:7}}>Password<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      {error&&<p role="alert" style={{color:'#c7374d'}}>The password was not accepted.</p>}
      <button className="btn primary" type="submit">Sign in</button>
    </form>
  </main>;
}
