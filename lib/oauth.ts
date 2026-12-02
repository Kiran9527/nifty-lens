export type OAuthApp={clientId:string;redirect:string};
export function authorizationUrl(config:OAuthApp,state:string){
  const url=new URL('https://api.upstox.com/v2/login/authorization/dialog');
  url.search=new URLSearchParams({response_type:'code',client_id:config.clientId,redirect_uri:config.redirect,state}).toString();
  return url.toString();
}
export function validOAuthState(expected:{state:string;expires:number}|null,state:string|null,cookie:string|undefined,now=Date.now()){
  return !!expected&&expected.expires>now&&!!state&&state===expected.state&&cookie===state;
}
export const connectionErrors:Record<string,string>={
  state:'Your login session expired or could not be verified. Please start Upstox login again.',
  denied:'Upstox authorization was cancelled or declined. You can try again.',
  exchange:'Upstox did not complete the connection. Check your developer app credentials and registered redirect URL, then try again.',
};
