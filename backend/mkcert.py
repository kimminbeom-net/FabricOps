"""FabricOps: 처음 실행 때 HTTPS 용 자체 서명 인증서를 만듭니다.
사내 인증서가 있으면 data/tls/cert.pem · key.pem 을 그 파일로 바꿔 넣으면 됩니다."""
import datetime
import ipaddress
import os
import socket
import sys
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

out = Path(sys.argv[1] if len(sys.argv) > 1 else "tls")
out.mkdir(parents=True, exist_ok=True)

# --check: 예전 버전이 만든 인증서가 CA(다른 사이트 인증서도 서명 가능)면 지문을 출력하고 1 로 끝냄 → 배치 파일이 새로 만들고 신뢰 저장소에서 지움
if "--check" in sys.argv:
    try:
        old = x509.load_pem_x509_certificate((out / "cert.pem").read_bytes())
        ca = old.extensions.get_extension_for_class(x509.BasicConstraints).value.ca
    except Exception:
        sys.exit(0)
    if ca:
        print(old.fingerprint(hashes.SHA1()).hex())
        sys.exit(1)
    sys.exit(0)
host = socket.gethostname()
names = {"localhost", host}
ips = {"127.0.0.1"}
try:
    for a in socket.gethostbyname_ex(host)[2]:
        ips.add(a)
except Exception:
    pass
key = ec.generate_private_key(ec.SECP256R1())
subj = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"FabricOps {host}"), x509.NameAttribute(NameOID.ORGANIZATION_NAME, "FabricOps")])
now = datetime.datetime.now(datetime.timezone.utc)
san = [x509.DNSName(n) for n in sorted(names)] + [x509.IPAddress(ipaddress.ip_address(i)) for i in sorted(ips)]
cert = (x509.CertificateBuilder().subject_name(subj).issuer_name(subj).public_key(key.public_key())
        .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(days=825))
        .add_extension(x509.SubjectAlternativeName(san), critical=False)
        # CA 가 아닌 서버 전용 인증서: 이 PC 신뢰 저장소에 넣어도 key.pem 이 새면 다른 사이트 인증서를 만들 수 없음
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=False, crl_sign=False, content_commitment=False, key_encipherment=True,
                                     data_encipherment=False, key_agreement=False, encipher_only=False, decipher_only=False), critical=True)
        .add_extension(x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .sign(key, hashes.SHA256()))
kp = out / "key.pem"
kp.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
try:
    os.chmod(kp, 0o600)
except Exception:
    pass
(out / "cert.pem").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
print("인증서 생성:", out / "cert.pem", "·", ", ".join(sorted(names) + sorted(ips)))
