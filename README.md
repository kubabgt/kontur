# 🏔️ Kontur

Generator wysp i gór w 3D. Losuje teren, polewa go sztucznym deszczem, żeby porobiły się doliny i rzeki, i rysuje jako mapę z warstwicami. Gotową krainę można pobrać i wydrukować na drukarce 3D.

### 👉 [Otwórz Kontur](https://kubabgt.github.io/kontur/)

![Wyspa z nazwanymi szczytami, warstwicami i rzekami](img/zrzut.jpg)

## ✨ Co tu jest

- suwaki od grzbietów, szorstkości, erozji, poziomu morza i pory dnia
- miękkie cienie, rzeki, warstwice co 50 m i nazwy szczytów
- cztery palety: Mapa, Zima, Pustynia i Mars
- obracanie i przybliżanie myszą, palcami albo klawiaturą
- eksport do STL (100 × 100 mm) i PNG oraz link do dokładnie tej samej krainy

## 🤓 Jak to działa (w skrócie)

Na początku jest zwykły szum, trochę powyginany. Potem spływają po nim dziesiątki tysięcy kropel, które na stromym zabierają ziemię, a tam, gdzie zwalniają, ją zostawiają. Z tego robią się doliny, a najczęstsze trasy kropel zostają rzekami.

Całość rysuje własny renderer w WebGL2, bez three.js i innych bibliotek.

Testy sprawdzają między innymi, że to samo ziarno daje ten sam teren i że model STL nie ma dziur.

## 📁 Co jest w folderach

| Gdzie | Co tam jest |
| --- | --- |
| `js/terrain.js` | robienie terenu, erozja, szczyty i eksport STL |
| `js/gl.js` | rysowanie w WebGL2 i cienie |
| `js/worker.js` | liczenie w tle, żeby strona się nie cięła |
| `js/app.js` | suwaki, kamera i podpisy |
| `test/` | testy terenu i modelu |
| `css/` | wygląd strony |
| `img/` | zrzuty do tego README |
| `index.html` | strona, od niej wszystko startuje |

## 🚀 Jak odpalić u siebie

Nic nie trzeba instalować ani budować, wystarczy zwykły serwer plików:

```
python -m http.server
```

i wchodzisz na http://localhost:8000. Testy (potrzebny Node): `npm test`.
