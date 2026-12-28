// 로그인이 필요한 화면의 <head> 에서 env.js 바로 다음에 불러온다.
// - 로그인 토큰이 없으면 화면을 그리기 전에 로그인 화면으로 보낸다.
// - 토큰이 있으면 서버(/api/auth/me)에 아직 유효한지 묻고, 아니면 로그인 화면으로 보낸다.
// - 로그아웃은 window.chewrockLogout() 를 부른다.
(function () {
  function toLogin() {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    // replace: 뒤로 가기로 로그인 전 화면에 돌아오지 않게
    location.replace('/login.html')
  }
  window.chewrockLogout = toLogin

  if (!localStorage.getItem('token')) { toLogin(); return }

  fetch(apiUrl('/api/auth/me'), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } })
    .then(function (res) {
      if (res.status === 401) return toLogin()
      if (!res.ok) return
      return res.json().then(function (data) {
        // 토큰은 맞지만 계정이 지워진 경우
        if (!data || !data.user) toLogin()
      })
    })
    .catch(function () {
      // 인터넷이 끊긴 경우에는 로그인 화면으로 보내지 않는다 (다시 연결되면 각 화면의 요청이 처리)
    })

  // 로그아웃한 뒤 뒤로 가기를 누르면 브라우저가 저장해 둔 화면을 그대로 보여줄 수 있어서 다시 확인한다
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && !localStorage.getItem('token')) toLogin()
  })
})()
