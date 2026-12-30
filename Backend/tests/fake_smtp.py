"""A small stand-in for Gmail's mail server, on this machine: STARTTLS and SSL, sign-in with an app password, a
refused address and a daily limit. The tests talk to it with the same code that talks to Gmail."""
import base64
import datetime
import email
import email.policy
import socketserver
import ssl
import threading

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID


def certificate(folder) -> str:
    """A certificate for "localhost" and its key, in one file."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    t = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(t - datetime.timedelta(days=1))
            .not_valid_after(t + datetime.timedelta(days=2))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost")]), critical=False)
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True).sign(key, hashes.SHA256()))
    path = folder / "mail.pem"
    path.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
                     + cert.public_bytes(serialization.Encoding.PEM))
    return str(path)


class FakeGmail:
    def __init__(self, folder):
        self.pem = certificate(folder)
        self.user, self.password = "orders.deepwork@gmail.com", "abcdefghijklmnop"
        self.limited = False           # "Daily user sending limit exceeded"
        self.refuse: set[str] = set()  # addresses it does not accept
        self.inbox: list = []          # messages it accepted, parsed
        self.to: list[str] = []
        self.sign_ins = 0
        self.tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.tls.load_cert_chain(self.pem)
        gmail = self

        class Handler(socketserver.StreamRequestHandler):
            def setup(self):
                self.secure = self.server.implicit
                if self.secure:
                    self.request = gmail.tls.wrap_socket(self.request, server_side=True)
                super().setup()

            def say(self, text):
                self.wfile.write(text.encode() + b"\r\n")

            def line(self):
                return self.rfile.readline().decode().rstrip("\r\n")

            def handle(self):
                try:
                    self.talk()
                except (ConnectionError, ssl.SSLError, ValueError):
                    pass

            def talk(self):
                self.say("220 smtp.test ESMTP ready")
                signed_in, rcpt = False, None
                while True:
                    got = self.line()
                    if not got:
                        return
                    word = got.split()[0].upper()
                    if word in ("EHLO", "HELO"):
                        self.say("250-smtp.test at your service")
                        self.say("250-AUTH PLAIN LOGIN" if self.secure else "250-STARTTLS")
                        self.say("250 8BITMIME")
                    elif word == "STARTTLS":
                        self.say("220 2.0.0 Ready to start TLS")
                        self.connection = self.request = gmail.tls.wrap_socket(self.connection, server_side=True)
                        self.rfile, self.wfile = self.connection.makefile("rb", -1), self.connection.makefile("wb", 0)
                        self.secure = True
                    elif word == "AUTH":
                        kind, *rest = got.split()[1:]
                        if kind.upper() == "PLAIN":
                            raw = rest[0] if rest else (self.say("334 "), self.line())[1]
                            _, user, pw = base64.b64decode(raw).decode().split("\0")
                        else:
                            user = base64.b64decode(rest[0] if rest else (self.say("334 VXNlcm5hbWU6"), self.line())[1]).decode()
                            self.say("334 UGFzc3dvcmQ6")
                            pw = base64.b64decode(self.line()).decode()
                        if (user, pw) == (gmail.user, gmail.password):
                            signed_in, gmail.sign_ins = True, gmail.sign_ins + 1
                            self.say("235 2.7.0 Accepted")
                        else:
                            self.say("535-5.7.8 Username and Password not accepted. For more information, go to")
                            self.say("535 5.7.8  https://support.google.com/mail/?p=BadCredentials a1-2002 - gsmtp")
                    elif word == "MAIL":
                        if not signed_in:
                            self.say("530 5.7.0 Authentication Required")
                        elif gmail.limited:
                            self.say("550-5.4.5 Daily user sending limit exceeded. For more information on Gmail")
                            self.say("550 5.4.5 sending limits go to https://support.google.com/a/answer/166852 - gsmtp")
                        else:
                            self.say("250 2.1.0 OK")
                    elif word == "RCPT":
                        rcpt = got.split("<", 1)[1].split(">", 1)[0]
                        if rcpt in gmail.refuse:
                            self.say("550 5.1.1 The email account that you tried to reach does not exist. - gsmtp")
                        else:
                            self.say("250 2.1.5 OK")
                    elif word == "DATA":
                        self.say("354 Go ahead")
                        data = []
                        while (row := self.rfile.readline()) != b".\r\n":
                            data.append(row[1:] if row.startswith(b"..") else row)
                        gmail.inbox.append(email.message_from_bytes(b"".join(data), policy=email.policy.default))
                        gmail.to.append(rcpt)
                        self.say("250 2.0.0 OK 1735550000 a1-2002 - gsmtp")
                    elif word == "QUIT":
                        self.say("221 2.0.0 closing connection")
                        return
                    else:   # RSET, NOOP
                        self.say("250 2.0.0 OK")

        class Server(socketserver.ThreadingTCPServer):
            allow_reuse_address, daemon_threads = True, True

            def handle_error(self, request, client_address):   # a client that hung up (the first step of an SSL test)
                pass

        self.servers = {}
        for port, implicit in ((587, False), (465, True)):
            srv = Server(("127.0.0.1", 0), Handler)
            srv.implicit = implicit
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            self.servers[port] = srv

    def ports(self, port: int) -> int:
        return self.servers[port].server_address[1]

    def context(self) -> ssl.SSLContext:
        return ssl.create_default_context(cafile=self.pem)

    def close(self):
        for srv in self.servers.values():
            srv.shutdown()
            srv.server_close()
