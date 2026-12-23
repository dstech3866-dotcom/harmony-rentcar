// This form changes only the authenticated administrator's own password.
// Auth and role checks remain on the same Supabase client/server. No secrets are persisted.
export function bindPasswordChange(auth,document){
 const e=id=>document.getElementById(id);
 const dialog=e('password-dialog'),form=e('password-form'),trigger=e('password-change');
 const pass=e('new-password'),confirm=e('confirm-password'),code=e('password-code'),show=e('password-show');
 const verify=e('password-verify'),send=e('password-send-code'),status=e('password-status');
 const submit=e('password-submit'),close=e('password-close');
 let active=false,busy=false,targetId=null,verification=false,finished=false;
 const say=(message,error=false)=>{status.textContent=message;status.dataset.error=String(error);};
 const mask=()=>{show.checked=false;pass.type='password';confirm.type='password';};
 show.addEventListener('change',()=>{const type=show.checked?'text':'password';pass.type=type;confirm.type=type;});
 const wipe=()=>{pass.value='';confirm.value='';code.value='';mask();};
 const lock=value=>{busy=value;submit.disabled=value||finished;close.disabled=value;send.disabled=value;pass.disabled=value||finished;confirm.disabled=value||finished;code.disabled=value;show.disabled=value||finished;};
 const clear=()=>{wipe();targetId=null;verification=false;finished=false;verify.hidden=true;e('password-email').textContent='';say('');lock(false);};
 async function currentAdmin(){
  const {data,error}=await auth.getUser();
  if(error||data?.user?.app_metadata?.harmony_admin!==true) return null;
  return data.user;
 }
 trigger.onclick=async()=>{
  if(!active||busy||dialog.open)return;
  clear();dialog.showModal();lock(true);say('관리자 인증 확인 중...');
  try{
   const user=await currentAdmin();
   if(!active||!user||!user.id||!user.email){say('관리자 인증을 확인하지 못했습니다. 변경하지 않았습니다.',true);finished=true;return;}
   targetId=user.id;e('password-email').textContent=user.email;say('');
  }catch{say('인증 서비스에 연결하지 못했습니다.',true);finished=true;}
  finally{lock(false);}
 };
 close.onclick=()=>{if(!busy)dialog.close();};
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 dialog.addEventListener('close',clear);
 async function checkTarget(){
  if(!active||!targetId||!dialog.open)return false;
  const user=await currentAdmin();
  return Boolean(active&&user?.id===targetId);
 }
 send.onclick=async()=>{
  if(busy||!verification||finished)return;
  lock(true);
  try{
   if(!await checkTarget()){say('관리자 인증이 만료되었습니다. 변경하지 않았습니다.',true);finished=true;return;}
   const {error}=await auth.reauthenticate();
   if(error){say('인증번호 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.',true);return;}
   say('관리자 이메일로 인증번호를 보냈습니다. 확인 후 아래에 입력해 주세요.');
  }catch{say('인증번호를 보내지 못했습니다.',true);}
  finally{lock(false);}
 };
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy||finished||!active||!targetId)return;
  if(pass.value.length<12){say('12자 이상 새 비밀번호를 입력해 주세요.',true);return;}
  if(pass.value!==confirm.value){say('두 비밀번호가 일치하지 않습니다.',true);return;}
  if(verification&&!code.value.trim()){say('이메일 인증번호를 입력해 주세요.',true);return;}
  mask();lock(true);
  try{
   if(!await checkTarget()){say('관리자 인증이 만료되었거나 계정이 변경되었습니다. 저장하지 않았습니다.',true);finished=true;return;}
   const attributes={password:pass.value};
   if(verification)attributes.nonce=code.value.trim();
   const {data,error}=await auth.updateUser(attributes);
   if(error){
    switch(error.code){
     case 'reauthentication_needed':case 'reauthentication_not_valid':
      verification=true;verify.hidden=false;code.value='';say('이메일 인증번호를 받아 입력한 뒤 다시 저장해 주세요.',true);break;
     case 'weak_password': say('더 강력한 새 비밀번호를 입력해 주세요.',true);break;
     case 'same_password': say('기존과 다른 새 비밀번호를 입력해 주세요.',true);break;
     default:say('비밀번호 변경에 실패했습니다. 기존 관리자 창은 닫지 말고 인증 상태를 확인해 주세요.',true);
    }
    return;
   }
   if(data?.user?.id!==targetId){wipe();finished=true;say('변경 결과를 확인하지 못했습니다. 기존 창은 유지하고 새 창에서 로그인 여부를 확인해 주세요.',true);return;}
   wipe();verification=false;verify.hidden=true;finished=true;
   say('비밀번호 변경 완료! 기존 관리자 창은 닫지 말고 새 창에서 새 비밀번호로 로그인해 확인해 주세요.');
  }catch{wipe();finished=true;say('서버 응답을 확인하지 못했습니다. 다시 변경하기 전에 새 비밀번호의 로그인 여부를 확인해 주세요.',true);}
  finally{lock(false);}
 });
 return {setActive(value){active=Boolean(value);trigger.hidden=!active;if(!active&&dialog.open)dialog.close();}};
}
