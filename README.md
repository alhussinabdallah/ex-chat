# EX Chat

تطبيق دردشة بسيط يدعم إنشاء الخوادم والقنوات، وإرسال الرسائل الخاصة. يسجل كل مستخدم الدخول باسم مستخدم وكلمة مرور. يتضمن مؤشرًا لكتابة الرسائل، وإعادة الاتصال تلقائيًا عند انقطاع الإنترنت، ويحفظ بياناته في ملف JSON محلي.

## التشغيل

يتطلب Node.js 18 أو أحدث.

```bash
npm install
node server.js
```

ثم افتح [http://localhost:3000](http://localhost:3000).

يمكن تشغيله أيضًا بالأمر `npm start` بعد تثبيت الاعتماديات.

## بنية الملفات

```text
ex-chat/
├── server.js
├── package.json
├── README.md
├── .gitignore
├── public/
│   └── index.html
└── docs/
    ├── chat-phone.png
    ├── chat-phone-menu.png
    └── chat-desktop.png
```

يحفظ التطبيق بياناته في `data.json` بجانب `server.js`. هذا الملف مستثنى من Git مع `node_modules/`.

## لقطات الشاشة

### الهاتف

![واجهة الدردشة على الهاتف](docs/chat-phone.png)

### قائمة الهاتف

![قائمة التطبيق على الهاتف](docs/chat-phone-menu.png)

### الكمبيوتر

![واجهة الدردشة على الكمبيوتر](docs/chat-desktop.png)
