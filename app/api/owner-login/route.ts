import {makeOwnerCookie,safeReturnPath,verifyOwnerPassword} from '../../../lib/owner-auth';

export const dynamic='force-dynamic';
export async function POST(request:Request){
  const url=new URL(request.url);
  if(request.headers.get('origin')!==url.origin)return new Response('Same-origin form required.',{status:403});
  const form=await request.formData(),password=String(form.get('password')||'');
  if(!await verifyOwnerPassword(password))return Response.redirect(new URL('/login?error=invalid',url),303);
  const destination=String(form.get('return_to')||'/');
  const path=safeReturnPath(destination,url.origin);
  return new Response(null,{status:303,headers:{Location:path,'Set-Cookie':await makeOwnerCookie(),'Cache-Control':'no-store'}});
}
