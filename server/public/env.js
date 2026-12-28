// 서버 주소 / 실행 환경 설정.
// 웹(브라우저)에서는 화면과 서버가 같은 주소라서 비워둔다.
// 모바일 앱으로 빌드할 때는 app/scripts/prepare-web.mjs 가 이 파일을 덮어쓴다 (서버 주소 + IS_APP=true).
window.CHEWROCK_API_BASE = ''
window.CHEWROCK_IS_APP = false
window.apiUrl = function (path) { return (window.CHEWROCK_API_BASE || '') + path }
// 앱에서 열렸을 때 <html class="is-app"> → app.css 의 전체 화면 규칙이 적용됨
if (window.CHEWROCK_IS_APP) document.documentElement.classList.add('is-app')
