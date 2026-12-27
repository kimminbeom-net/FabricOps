# Third-Party Notices · 제3자 소프트웨어 고지

FabricOps 자체는 [PolyForm Noncommercial 1.0.0](LICENSE) 으로 배포되지만, 아래 구성 요소는 **각자의 원래 라이선스**를 따릅니다. 이 프로젝트의 라이선스가 아래 구성 요소의 라이선스를 바꾸지 않습니다.

## 저장소에 포함된 구성 요소

| 구성 요소 | 위치 | 라이선스 | 출처 |
|---|---|---|---|
| xterm.js · addon-fit | `frontend/vendor/` | MIT (전문: `frontend/vendor/XTERM-LICENSE`) | https://github.com/xtermjs/xterm.js |
| three.js r152 (3D 랙 화면) | `frontend/vendor/three.min.js` | MIT (전문: `frontend/vendor/THREE-LICENSE`) | https://github.com/mrdoob/three.js |
| Pretendard (글꼴) | `frontend/fonts/` | SIL Open Font License 1.1 (전문: `frontend/fonts/Pretendard-LICENSE.txt`) | https://github.com/orioncactus/pretendard |

## 설치 시 내려받는 Python 패키지 (`backend/requirements.txt`)

저장소에는 포함되지 않으며 설치할 때 PyPI 에서 받습니다.

| 패키지 | 라이선스 |
|---|---|
| FastAPI | MIT |
| Starlette | BSD-3-Clause |
| Uvicorn | BSD-3-Clause |
| AsyncSSH | Eclipse Public License 2.0 |
| HTTPX | BSD-3-Clause |
| pypdf | BSD-3-Clause |
| pypdfium2 (PDFium 포함) | BSD-3-Clause, Apache-2.0 |
| itsdangerous | BSD-3-Clause |
| cryptography | Apache-2.0 또는 BSD-3-Clause |
| regex | Apache-2.0 |
| pyserial | BSD-3-Clause |

## 상표

Cisco, Juniper, Arista, Huawei, Fortinet 등 화면에 나오는 제조사 · 제품 이름은 각 소유자의 상표이며, **호환 장비를 표시하는 용도로만** 씁니다. 제조사 로고 이미지는 포함하지 않습니다. FabricOps 는 이들 제조사와 제휴하거나 보증을 받은 제품이 아닙니다.
