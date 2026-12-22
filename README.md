# SesAtlası

Türkçe müzik kataloğu, kaynaklı hikâyeler ve değerlendirmeler için yerel öğrenci projesi. React ve TypeScript arayüzü aynı adresteki Express API ile konuşur. PostgreSQL bağlantısı yalnızca sunucudadır. Bir ödeme sağlayıcısı, ücretli API anahtarı veya bulut hesabı kullanılmaz.

## Windows üzerinde kurulum

Node.js 24, pnpm 11 ve PostgreSQL 18 kullanıldı. Proje klasöründe PowerShell açın.

```powershell
pnpm install --frozen-lockfile
./db.ps1
pnpm build
pnpm start
```

[Uygulamayı aç](http://127.0.0.1:5173). Paketler ve derleme mevcutsa yalnızca `./db.ps1` ve `node --env-file=.env.local server.ts` yeterli. Aynı anda tek uygulama sunucusu çalıştırın. Sunucu Ctrl+C ile durur. Yerel PostgreSQL kümesini durdurmak için aşağıdaki komutu kullanın.

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe' -D .atlasdb stop
```

db.ps1 proje içinde .atlasdb kümesi oluşturur ve 127.0.0.1 üzerindeki 55439 portunu kullanır. Ayrı PostgreSQL kurulumunda projeye özel boş veritabanının DATABASE_URL bağlantısını .env.local dosyasında tanımlayıp db.ps1 adımını atlayın. Sunucu açılırken schema.sql uygulanır. .env dosyaları, .mail, .backups ve veri dizinleri paylaşılmamalıdır.

## Ücretsiz müzik verisi

- [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) ticari olmayan kullanım için ücretsiz. İstekler sunucudan SesAtlasi/0.2.0 başlığıyla, en az 1,15 saniye arayla yapılır. Aynı anda gelen aynı sorgular birleştirilir. 503 ve 429 yanıtlarında bekleme uygulanır. Ticari kullanım öncesinde koşulları yeniden kontrol edin.
- Yerel aramayı denemek için `gulpembe` veya `baris manco` yazın. Dış aramayı yalnızca **Şarkı** veya **Albüm** düğmesi başlatır. Seçilen sonuç MusicBrainz kimliğiyle yerel kataloğa girer. Katalog dış servis kesintisinde kullanılabilir. Yeni içe aktarılan eserler varsayılan olarak etiketsizdir.
- [Cover Art Archive](https://musicbrainz.org/doc/Cover_Art_Archive) küçük kapakları albüm baskısına göre sunar. Baskıda görsel yoksa ve albüm grubu biliniyorsa gruptan da denenir. Haklar sahiplerine aittir. Bulunamayan kapaklarda özgün çizim gösterilir. İlk istekte internet gerekir.
- Arama sonuçları ve ön kapaklar 24 saatlik önbelleğe girer. Kalıcı katalog kayıtları ayrı tutulur. pilot.json dosyası başlangıç verisini içerir. seed.mjs eksik albüm verilerini geliştirme sırasında tamamlamak içindir.
- [MusicBrainz lisansları](https://musicbrainz.org/doc/About/Data_License) ve [istek sınırları](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) geçerlidir. Başlangıç içeriklerinin kaynak bağlantıları stories.json ve schema.sql içindedir.

## Kullanım ve roller

1. Doğrulama için yalnızca test e-postası ve benzersiz bir test parolası kullanın. Kayıt, e-posta doğrulama ve parola kurtarma iletileri yalnızca .mail klasörüne .eml olarak yazılır. Kodlar tek kullanımlık ve 30 dakika geçerlidir. Dış e-posta teslimi yapılandırılmadı. Profilde doğrulama isteğe bağlıdır.
2. **Kitaplığım** üzerinden liste oluşturun. Eser sayfasındaki **Listelerime ekle** bölümünden ekleme ve çıkarma yapın. Yıldız veya inceleme eklenen eserler **Günlüğüm** bölümünde görünür. Kullanıcı adınıza basarak profil, zevk analizi, takip ve hesap silme işlemlerini açın. Hesap silinirse ilgili listeler, değerlendirmeler, takipler, şikâyetler ve yazılmış hikâyeler de silinir.
3. Roller sunucu tarafında denetlenir. Yeni hesaplar üyedir. Bilgisayardaki yetkili operatör, yalnızca bu yerel proje için seçtiği ayrı test hesaplarına aşağıdaki gibi rol verebilir. Örnekleri kayıt sırasında seçtiğiniz kullanıcı adlarıyla değiştirin ve sayfayı yenileyin.

```powershell
node role.mjs editorDeneme editor
node role.mjs yoneticiDeneme admin
node role.mjs editorDeneme member
```

4. Üye, eserde kaynaklı hikâye önerir. Beklerken düzenleyebilir veya silebilir. Editör panelinde 19 başlangıç önerisi inceleme bekler. Kaynakları açıp her iddiayı kontrol edin, yayın ve telif koşullarını inceleyin, kararı gerekçeyle kaydedin. Kaynağı silinen iddia doğrulanmamış görünür. Editörün kararı mutlak doğruluk garantisi vermez. Dağlar Dağlar kurulumda görünen örnek içeriktir.
5. Üye, hikâye veya inceleme için gerekçeli şikâyet açabilir. Yönetim panelinde şikâyet ve içerik birlikte görüntülenir. Yönetici gerekçeli karar verir, içeriği kaldırabilir, üye hesabını askıya alabilir veya onayla silebilir.

## Şarkıyı tanı

[SesAtlası](http://127.0.0.1:5173) içinde üst çubuktaki mikrofon simgesini seçin. Yerel eşleştirme için üyelik veya API anahtarı gerekmez. AudD ile arama isteğe bağlıdır. Başlangıç kataloğunda Kevin MacLeod'un 60 kaydının **ilk 16 saniyesi** bulunur. MusicBrainz'den alınan sanatçı, albüm veya kapak verisi tek başına sesle tanıma sağlamaz.

- **Test kataloğu** içindeki **Hazır parmak iziyle dene** dört izinli kayıttan birinin gürültülü ve yankılı kesitine ait parmak izini gerçek katalogla karşılaştırır. Mikrofon açılmaz.
- **Dosyadan tanı** ile [sample-1.wav](audio-lab/examples/sample-1.wav) seçildiğinde Monkeys Spinning Monkeys bulunmalıdır. [outside.wav](audio-lab/examples/outside.wav) katalog dışı kontroldür. Tarayıcının çözebildiği 3–90 saniyelik, en fazla 18 MB dosyanın ilk 6 saniyesi kullanılır.
- **Mikrofonla tanı** seçeneğinde izin verip kayıt başladığında diğer bir cihazdan [örneklerden](audio-lab/examples/) birini çalın. Mikrofon erişimi için localhost, 127.0.0.1 veya HTTPS gerekir. Dinleme altı saniye sürer. İptal, sayfa değişimi ve kayıt sonu mikrofon akışını kapatır. İzin vermeyen kullanıcı dosyadan veya metinle arayabilir.
- Kayıt sırasında geri sayım ve tarayıcı destekliyorsa mikrofon seviyesi görünür. Seviye 1,2 saniye boyunca çok düşük kalırsa uyarı çıkar. Gösterge dijital sinyalin göreli düzeyini ölçer. Ortam gürültüsü de göstergeyi yükseltebilir.
- Sonuçtan eser sayfasına geçilebilir. Tanıma kataloğu aranabilir. **Kaynak** bağlantısı arşivdeki özgün kaydı ayrı sekmede açar. Uygulama tam müzik dosyası barındırmaz.

Mikrofon ve dosya sorguları tarayıcı belleğinde işlenir. Yerel aramada kullanıcının sesi veya sorgu parmak izi sunucuya gönderilmez. İstemci eşleştirme sırasında kayıtlı referans parmak izlerini indirir. Dört frekans bandındaki tepe noktaları farklı zaman kaymalarında karşılaştırılır. Sessiz giriş, zayıf eşleşme ve birbirine çok yakın adaylar için eser önerilmez.

Editör, şarkı sayfasında kullanım hakkını onayladığı 10–90 saniyelik bir kayıt seçerek referans ekleyebilir veya kaldırabilir. Eser başına bir referans saklanır. Yalnızca editörün kaydettiği parmak izi sunucuda tutulur ve ziyaretçilere açılır. Kurulumda başlangıç verisi bir kez eklenir. Silinen referanslar sunucunun yeniden başlatılmasıyla geri gelmez.

### AudD ile isteğe bağlı arama

Yerel arama sonuç vermezse ve ücretsiz hak varsa her kesit için ayrı onay istenir. **Bir kez gönder** seçilince tarayıcı ilk 3–6 saniyeyi 8 kHz, 16 bit, tek kanallı sese dönüştürüp yerel sunucuya iletir. Sunucu yalnızca bu kesiti WAV olarak AudD’ye gönderir. Dosya adı ve etiketler aktarılmaz. Çevredeki konuşmalar kayda girebilir. İzin olmayan sesleri göndermeyin. **Gönderme** ile, ekrandan çıkıldığında veya onay için 60 saniye geçince uygulama bekleyen örneği bırakır. SesAtlası bu sesi diske veya veritabanına kaydetmez. Harici işleme AudD’nin koşullarına tabidir.

[AudD standart tanıma](https://docs.audd.io/) için yalnızca herkese açık `test` anahtarı kullanılır. Hesap, kart, özel anahtar, ücretli yedek servis veya otomatik tekrar yoktur. Bu kurulumun tamamı son 24 saatte en fazla 10 gönderim yapabilir. Sunucu her deneme için göndermeden önce PostgreSQL’de bir zaman damgası ayırır. Başarısız istekler de sayılır. Sunucuyu yeniden başlatmak kotayı sıfırlamaz. Görünen zaman yerel sınırla ilgilidir. AudD kendi limitini daha erken uygulayabilir.

AudD sonucunun sanatçısı ve başlığı katalogdaki bir şarkıyla eşleşirse eser sayfası açılabilir. Diğer sonuçları **MusicBrainz’de ara** ile sanatçı ve başlığa göre arayıp doğru sürümü seçin. Eserde varsa kapak ve yayımlanmış hikâyeler gösterilir.

### Türkçe kayıt denemesi

Bandista’nın [Daima!](https://bandista.org/album/daima/) ve [LA](https://bandista.org/album/la/) albümlerinden 10 ayrı kaydın altışar saniyelik kesitleri denendi. Yerel katalog eşleşme vermedi. AudD 10 yanıt verdi. Türkçe karakterler ve noktalama normalleştirilerek yapılan sanatçı ve eser adı denetimi 9/10 oldu. Kalan yanıtta aynı eser konuk sanatçı bilgisiyle döndü (Kara, Kizil Ve Sair feat. Enzo Ikah). [Sonuç dosyası](audio-lab/turkish-results.json) otomatik karşılaştırmayı korur. Bunlar tek grubun doğrudan dijital kayıtlarıdır. Sonuçlar diğer sanatçıları ve ortamdan mikrofonla tanımayı ölçmez.

`node audio-lab/turkish.mjs` çalışır durumdaki uygulamayla ve grubun sitesinden alınan kesitlerle sadece yerel tanımayı sınar. `--send-free` parametresi ayrıca harici servise gönderim yapar, en fazla 10 ücretsiz hakkı kullanır ve sonuç dosyasını yeniden yazar. Standart testlerde harici tanıma çağrısı yapılmaz.

### Örnekler ve izinler

Kevin MacLeod (incompetech.com) · [Sanatçının kullanım koşulları](https://incompetech.com/music/royalty-free/faq.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Arşiv koleksiyonu](https://archive.org/details/KevinMacLeod_2019-04_Discography). Kesitler kısaltılıp 8 kHz tek kanallı sese dönüştürüldü. Başlıklar, kaynak bağlantıları ve yapılan değişiklikler [CREDITS.md](audio-lab/CREDITS.md) içindedir. Örnekleri paylaşırken atıfları, değişiklik bilgisini ve lisans bağlantısını koruyun.

### Tanıma testlerini tekrarlamak

1. `node audio-lab/benchmark.mjs` veya `pnpm test:audio` kayıtlı parmak izleriyle çevrimdışı çalışır. [results.json](audio-lab/results.json) her koşul için kaynağı, zaman konumunu, beklenen sınıfı ve bulunan eseri listeler. Katalog içi en az 51/60, katalog dışı en fazla 3/60 yanlış kabul ve tüm örneklerin işlenebilir olması aranır.
2. `node audio-lab/browser-check.mjs` veya `pnpm test:recorder` ile [geçici yerel test sayfasını](http://127.0.0.1:53203) açıp testi başlatın. Sunucu beş dakika sonra kapanır. Dört eşleşme, bir katalog dışı kesit, sanal ses akışından MediaRecorder kaydı ve akışın kapatılması kontrol edilir. Fiziksel mikrofon ve hoparlör kullanılmaz.
3. Parmak izi çıkarma yöntemi değişirse `pnpm prepare:audio` çalıştırın. Bu işlem sırasıyla `node audio-lab/fetch.mjs` ve `node audio-lab/prepare.mjs` çalıştırır. [sources.json](audio-lab/sources.json) kayıt kimliklerini ve kesitlerin SHA-256 değerlerini içerir. Eksikler İnternet Arşivi'nden kısmi isteklerle alınır. `.audio-cache/` sürüm kontrolünün ve tarayıcıya sunulan dizinin dışındadır. Projedeki beş küçük WAV yalnızca yerel test içindir. Hazır deneme için uygulamaya sadece parmak izleri kopyalanır. Yeniden üretimden sonra testi ve derlemeyi tekrarlayın. Mevcut veritabanındaki referanslar otomatik güncellenmez.

## Doğrulama ve yedekler

- `node --test unit.mjs test.mjs` ayrı PostgreSQL şeması ve 53197 portu kullanır. Kimlik doğrulama, sahiplik, moderasyon, önbellek, kuyruk, mikrofon izinleri, iptal ve tanıma kataloğu kontrollerini içerir.
- `node live.mjs` 53198 portunda gerçek proje kataloğunu açıp kapaklar ile iki arama sonucunu denetler. Önbellekte olmayanlar için internet kullanır.
- `node load.mjs` 53199 portunda geçici şemaya 10.000 sentetik inceleme yükler. 5 dakika boyunca 3 saniyede bir 20 paralel katalog isteği yapar. Yanıt gövdesi tamamen okunduğunda süre kaydedilir. Dış servis ve görsel indirme dahil değildir.
- `node backup.mjs test` sentetik tabloyu şifreler, ayrı geçici veritabanına geri yükler ve bozulmuş yedeği reddettiğini denetler.
- Gerçek yerel yedek için PowerShell 7 oturumunda aşağıdaki komutları kullanın. Her gün aynı güvenli parolayı kullanarak manuel yedek alın. Parolayı yedekten ayrı saklayın. .backups klasörünü koruyun. Yedek oturum, kurtarma kodu ve önbellek verisi içermez.

```powershell
$env:ATLAS_BACKUP_KEY = Read-Host 'En az 20 karakterlik ayrı yedek parolası' -MaskInput
node backup.mjs save
```

Geri yüklemede aynı parola ile `node backup.mjs restore .backups/DOSYA.atlas` komutunu çalıştırın. Yeni veritabanının adı terminalde gösterilir. Bağlantı adresindeki veritabanı adını yalnızca geri dönüşü doğruladıktan sonra değiştirin. İşiniz bitince `Remove-Item Env:ATLAS_BACKUP_KEY` ile oturum değişkenini temizleyin.

## Pilot sınırları

Yerel geliştirme sürümünü internete açmayın. Gerçek katılımcılar için izinler, veri sorumluluğu, saklama ve silme planı, gerçek e-posta teslimi, içerik ve ses hakları, ikinci cihazda kurulum/geri dönüş ve gönüllü görev ölçümleri ayrıca doğrulanmalı. Günlük yedekleme otomatik zamanlanmadı.

## 17 Aralık 2026 yerel doğrulama kaydı

- 167 yerel eser MusicBrainz kimliğiyle eşleşti. Pilot içe aktarımı sanatçı, normalleştirilmiş başlık ve eser türünü kullanır. İki farklı albümde yer alan iki şarkının alternatif kayıtları ayrı kartlara dönüştürülmedi. Aynı adlı şarkı ve albüm ayrı kartlardır.
- 15 baskının 13'ünde kapak görüntülendi. Müzeyyen Senar ve Barış Manço 20.Sanat Yılı Disco Manço baskılarında arşiv 404 döndürdü.
- Tarayıcıda ana sayfa, 360 piksel düzen, arama, kayıtlı albüm detayı, ses dosyası seçimi, hazır örnekten esere geçiş ve kaynak bağlantıları kontrol edildi.
- Windows üzerinde Node 24, PostgreSQL 18 ve yerel HTTP ile yapılan 300,8 saniyelik sentetik yük testinde 10.000 inceleme, 20 paralel istek ve toplam 2.000 başarılı yanıt ölçüldü. Başarısız istek yoktu. Katalog okuma p95 süresi 314,25 ms oldu. Sonuç dış servis sürelerini ve tarayıcı çizimini kapsamaz.
- Parola korumalı yedek ve değiştirilmiş yedeğin reddi sentetik tabloda doğrulandı. Gerçek katılımcı, fiziksel mikrofon ve ikinci cihaz testi yapılmadı.

### Ses tanıma ölçümü

60 referans ve 60 farklı katalog dışı kayıttan altışar saniyelik kesitler üretildi. Aynı 120 kayıt üç koşulda kullanıldı. Temiz ve gürültülü sorguların başlangıç zamanları aynıdır. Ek testte başka bir başlangıç konumu kullanıldı. Light Awash kaydında sessiz giriş atlandı. Kontrol grubundaki benzer düzenlemeler ayrı kayıt kabul edildi.

| Koşul | Doğru tanıma | Katalog içi kaçırma | Katalog dışı yanlış kabul |
| --- | ---: | ---: | ---: |
| Temiz | 60/60 (%100) | 0 | 2/60 (%3,33) |
| Gürültü ve yankı, 15 dB | 59/60 (%98,33) | 1 | 1/60 (%1,67) |
| Farklı kesit, 180–2500 Hz filtre, gürültü ve yankı, 12 dB | 59/60 (%98,33) | 1 | 1/60 (%1,67) |

Katalog içinde yanlış eser adı verilmedi. Groove Grove ve Smoother Move birer koşulda bulunamadı. Merry Go - Distressed üç koşulda Merry Go ile, Wisps of Whorls temiz seste Grave Matters ile karıştı. Süre ölçümü yalnız eşleştirmeyi kapsar. Eşikler bu pilot üzerinde geliştirildi. Sorgular aynı sanatçının aynı dijital kayıtlarından oluşturuldu. Bu sonuçlar fiziksel mikrofon, farklı ortam veya genel müzik kataloğu için doğruluk tahmini sağlamaz.
