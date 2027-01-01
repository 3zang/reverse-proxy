const TEMPLATE = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
  <link rel="shortcut icon" href="https://ikms.eu.org/docker/fav.png">

  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DockerHub 镜像加速代理</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      line-height: 1.2;
      color: #000;
      margin: 0;
      padding: 30px;
    }
    .container {
      max-width: 1080px;
      margin: 0 auto;
      padding: 20px;
    }
    h1 {
      font-size: 2em;
      margin-bottom: 0.5em;
      color: #9d0e06;
      font-weight: 900;
    }
    p {
      margin-bottom: 1.5em;
    }
    pre {
      background: #2d2d2d;
      color: #f8f8f2;
      padding: 20px;
      border-radius: 5px;
      overflow-x: auto;
      position: relative;
    }
    pre::before {
      content: " ";
      display: block;
      position: absolute;
      top: 10px;
      left: 10px;
      width: 12px;
      height: 12px;
      background: #ff5f56;
      border-radius: 50%;
      box-shadow: 20px 0 0 #ffbd2e, 40px 0 0 #27c93f;
    }
    code {
      font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace;
      font-size: 0.875em;
    }
    .copy-button {
      position: absolute;
      top: 10px;
      right: 10px;
      background: #007aff;
      color: white;
      border: none;
      padding: 5px 10px;
      border-radius: 5px;
      cursor: pointer;
      opacity: 0;
      transition: opacity 0.3s;
    }
    pre:hover .copy-button {
      opacity: 1;
    }
    .custom-button {
      display: inline-block;
      padding: 0 5px;
      color: #919ca7;
      text-align: center;
      text-decoration: none;
      font-size: 14px;
      font-weight: 900;
      cursor: pointer;
    }
    .custom-button:hover {
      background-color: #7c858e;
      color: #ffffff;
    }
  </style>
  <style type="text/css">.rm-draggable-icon[data-v-ec2bf3d2]{position:absolute;right:0;z-index:999999999}.rm-draggable-icon__header[data-v-ec2bf3d2]{width:100%;display:flex;flex-direction:row;justify-content:flex-end;align-items:center;cursor:pointer}.rm-draggable-icon__close-btn[data-v-ec2bf3d2]{width:18px;height:18px;margin:0 0 2px 0}.rm-draggable-icon__main[data-v-ec2bf3d2]{cursor:pointer}.rm-draggable-icon__icon-label[data-v-ec2bf3d2]{display:flex;flex-direction:column;justify-content:center;align-items:center;width:60px;height:60px;border-top-left-radius:20px;border-bottom-left-radius:20px;background-color:#fff;text-align:center;box-shadow:0 2px 6px 1px rgba(0,0,0,.15);color:#0d1216;-moz-user-select:none;-webkit-user-select:none;user-select:none}.rm-draggable-icon__icon-label-active[data-v-ec2bf3d2],.rm-draggable-icon__icon-label[data-v-ec2bf3d2]:hover{width:80px;background-color:#617ee7;color:#fff}.rm-draggable-icon__icon-img[data-v-ec2bf3d2]{width:30px;height:30px;border-radius:15px}.rm-draggable-icon__name[data-v-ec2bf3d2]{font-size:12px;margin-top:2px}</style><style type="text/css">.rm-draggable-icon__tip.is-light[x-placement^=top]{border:1px solid #eaebec!important}.rm-draggable-icon__tip.is-light[x-placement^=top]>.popper__arrow{border-top-color:#eaebec!important}.rm-draggable-icon__icon-container{width:30px;height:30px}.rm-draggable-icon__close-tips{transform-origin:center bottom;z-index:2004;display:block;margin-bottom:12px;position:absolute;top:-42px;min-width:72px;max-width:145px;padding:10px;width:160px;border-radius:4px;background:#fff;border:1px solid #eaebec;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;line-height:14.4px}.rm-draggable-icon__close-tips-zh{width:72px}.rm-draggable-icon__close-tips-en{width:145px}.rm-draggable-icon__close-btn-text{font-size:12px;font-weight:400;color:#000}.rm-draggable-icon__close-btn-arrow{border-width:6px;position:absolute;left:140px;top:35px;bottom:-6px;display:block;width:0;height:0;border-style:solid;border-color:transparent;border-top-color:#eaebec}.rm-draggable-icon__close-btn-arrow-en{left:140px}.rm-draggable-icon__close-btn-arrow-zh{left:74px}.rm-draggable-icon__close-btn-arrow:after{content:" ";border-width:5px;position:absolute;top:-6px;left:-5px;display:block;width:0;height:0;border-color:transparent;border-style:solid;border-top-color:#fff}</style></head>
<body>
<div class="container">
  <center><img src="https://ikms.eu.org/docker/logo.png" width="260em" style="margin-top: -25px;"><br><h1>DockerHub 镜像加速代理</h1></center>
  <h3>设置 registry mirror</h3>
  <pre><code>
sudo tee /etc/docker/daemon.json &lt;&lt;EOF
{
    "registry-mirrors": ["https://__DOCKER_HOST__"]
}
EOF</code><button class="copy-button" onclick="copyCode(this)">复制代码</button></pre>
  <pre><code>
sudo systemctl daemon-reload &amp;&amp; sudo systemctl restart docker</code><button class="copy-button" onclick="copyCode(this)">复制代码</button></pre>
  <h3>使用 docker hub proxy</h3>
  <h4 style="font-weight: 400;">将原拉取镜像命令：</h4>
  <pre><code>
docker pull _/hello-world</code><button class="copy-button" onclick="copyCode(this)">复制代码</button></pre>
  <h4 style="font-weight: 400;">替换为下面的加速拉取镜像命令：</h4>
  <pre><code>
docker pull __DOCKER_HOST__/_/hello-world</code><button class="copy-button" onclick="copyCode(this)">复制代码</button></pre>
  <center style="margin-top: 2rem;"><p style="color: #2a7903;font-size: 14px;font-weight: 500;">本站使用Cloudflare CDN进行加速，想要获得更好的速度，可以使用<a href="https://github.com/XIU2/CloudflareSpeedTest" class="" style="text-decoration: none; color: #2a7903; font-weight: 900;">优选IP</a>。</p><a href="http://creativecommons.org/licenses/by-nc-sa/4.0/" class="custom-button">COPYRIGHT BY-NC-SA 4.0</a> | <a href="https://cloudflare.com/" class="custom-button">POWERED CLOUDFLARE</a></center>
</div>
<script>
  function copyCode(button) {
    const code = button.previousSibling;
    const textArea = document.createElement('textarea');
    textArea.value = code.textContent;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    button.textContent = '已复制';
    setTimeout(() => {
      button.textContent = '复制代码';
    }, 2000);
  }
</script>


</html>`;
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderDockerPage(host) {
  return TEMPLATE.replaceAll('__DOCKER_HOST__', escapeHtml(host));
}