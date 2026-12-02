# Despliegue en Oracle Cloud Always Free

Guía para publicar PIXEL ARCADE en una VM gratuita de Oracle Cloud con
**HTTPS automático** (Caddy + Let's Encrypt), **Node 24** y la base SQLite
persistente.

```
Internet ──HTTPS(443)──► Caddy ──HTTP interno──► Node/Express ──► SQLite
                         (TLS)                    :3000          ./data
```

## Por qué esta plataforma

- **Costo $0**: Always Free no vence (2 AMD Micro o 2 OCPU / 12 GB Ampere A1).
- **Disco persistente**: el ranking sobrevive reinicios y redeploys.
- **Sin sleep**: no hay arranques en frío de 1 minuto en plena feria.
- **10 TB de salida/mes**: cada dispositivo descarga ~42 MB de modelos
  MediaPipe la primera vez.
- El reconocimiento corre en el navegador; el servidor no necesita GPU.

> La app no tiene login: cualquiera con la URL puede cargar puntajes.
> Si la vas a dejar pública, agregá la protección básica del final.

## Camino rápido (un solo comando)

Después de crear la VM y abrir los puertos (pasos 1 y 2), el resto —Docker,
firewall interno, clonado, `.env` y arranque— lo hace el script incluido:

```bash
curl -fsSL https://raw.githubusercontent.com/Rakatamon-555/Feria2026/master/scripts/bootstrap-vm.sh -o bootstrap.sh
bash bootstrap.sh pixel-arcade.duckdns.org
```

Es idempotente: al volver a ejecutarlo actualiza el código y reconstruye la
app **sin tocar `data/`**. Los pasos 3 a 6 quedan como referencia manual.

## 1. Crear la VM

1. Entrá a <https://signup.cloud.oracle.com> y creá la cuenta (pide tarjeta
   solo para verificar identidad; Always Free no cobra).
2. Elegí bien la **home region** (no se puede cambiar): para Ecuador sirve
   *São Paulo* (latencia baja) o *US East (Ashburn)*.
3. Consola → **Compute → Instances → Create instance**:
   - **Image**: Canonical Ubuntu 24.04
   - **Shape**: `VM.Standard.E2.1.Micro` (AMD, siempre disponible) o
     `VM.Standard.A1.Flex` con 1 OCPU / 6 GB si hay capacidad.
   - **Boot volume**: 50 GB (entra en los 200 GB gratis).
   - Descargá o seleccioná tu **clave SSH**.
4. Anotá la **IP pública** de la instancia.

> Si aparece "Out of host capacity" con Ampere, probá otro Availability
> Domain o usá el Micro AMD: alcanza para Node + SQLite + Caddy.

## 2. Abrir los puertos (dos capas)

**a) Security List de Oracle** (Networking → VCN → Security Lists →
Default Security List → Add Ingress Rules):

| Origen | Protocolo | Puerto |
|---|---|---|
| 0.0.0.0/0 | TCP | 80 |
| 0.0.0.0/0 | TCP | 443 |
| tu IP | TCP | 22 |

**b) Firewall interno de la imagen Ubuntu de OCI** (por SSH):

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

> Sin este segundo paso el puerto figura abierto en Oracle pero la VM sigue
> rechazando las conexiones (error típico: el certificado nunca se emite).

## 3. Apuntar un dominio a la VM

**Opción rápida (sin registrar nada):** usá la IP con `nip.io`:

```
SITE_ADDRESS=129.213.45.10.nip.io
```

**Opción estable para la feria:** creá un subdominio gratis en
<https://www.duckdns.org>, poné la IP de la VM y usá:

```
SITE_ADDRESS=pixel-arcade.duckdns.org
```

Caddy obtiene el certificado solo cuando el dominio ya resuelve a la IP y los
puertos 80/443 están abiertos.

## 4. Instalar Docker en la VM

```bash
ssh ubuntu@<IP>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
docker compose version
```

## 5. Subir el proyecto

**Si ya está en GitHub:**

```bash
git clone https://github.com/<usuario>/<repo>.git pixel-arcade
cd pixel-arcade
```

**Si todavía no lo subiste**, desde tu PC:

```bash
scp -r "C:\ruta\al\proyecto" ubuntu@<IP>:~/pixel-arcade
```

> No copies `node_modules/` ni `data/` (la base se crea sola en la VM).

## 6. Configurar y arrancar

```bash
cd ~/pixel-arcade
cp .env.example .env
nano .env          # completá SITE_ADDRESS
mkdir -p data
sudo docker compose up -d --build
```

Verificar:

```bash
sudo docker compose ps
curl -fsS https://<SITE_ADDRESS>/api/health
# {"ok":true,"players":0,"scores":0}
```

Abrí `https://<SITE_ADDRESS>` desde el celular: la cámara debe pedir permiso
sin advertencias de certificado.

## 7. Respaldos

El contenedor trae un script que usa `VACUUM INTO` (seguro con el servidor
andando) y conserva los últimos 14 respaldos en `data/backups/`:

```bash
sudo docker compose exec -T app node scripts/backup-db.js
```

Programarlo todos los días a las 03:00:

```bash
(crontab -l 2>/dev/null; echo "0 3 * * * cd $HOME/pixel-arcade && /usr/bin/docker compose exec -T app node scripts/backup-db.js >> $HOME/pixel-arcade/backups.log 2>&1") | crontab -
```

Para una copia fuera de la VM, traela a tu PC:

```bash
scp ubuntu@<IP>:~/pixel-arcade/data/backups/*.db .
```

## 8. Actualizar la app

```bash
cd ~/pixel-arcade
git pull
sudo docker compose up -d --build
```

La base queda intacta porque vive en `./data`.

## 9. Proteger el acceso (opcional)

Para que solo la feria pueda cargar puntajes, agregá autenticación básica en
`Caddyfile` dentro del bloque del sitio:

```caddyfile
	basic_auth {
		feria $2a$14$HASH_GENERADO
	}
```

Generá el hash:

```bash
sudo docker compose exec caddy caddy hash-password --plaintext 'tu-clave'
sudo docker compose restart caddy
```

## Problemas frecuentes

| Síntoma | Causa / solución |
|---|---|
| El certificado nunca se emite | El dominio no resuelve a la IP, o falta abrir 80/443 en la Security List **y** en iptables. |
| `502 Bad Gateway` | El contenedor `app` no arrancó: `sudo docker compose logs app`. |
| `SQLITE_CANTOPEN` o base vacía tras reiniciar | La carpeta `data/` no está montada o no tiene permisos. Verificá `./data:/app/data`. |
| `docker compose` no existe | Docker viejo: reinstalar con `get.docker.com`. |
| La VM quedó sin IP pública | En OCI, la IP efímera se mantiene mientras la instancia exista; si la terminás, cambia. Actualizá DNS. |
| Se corta por memoria en el Micro | Cambiá a A1 (1 OCPU / 6 GB) o agregá swap de 1 GB. |
| La app anda pero la cámara no | Entrá por `https://` (no `http://`) y aceptá el permiso. |

## Notas de operación

- `data/` y `.env` **no** se versionan (ya están en `.gitignore`).
- El contenedor de Node no expone el puerto 3000 al host: solo Caddy lo ve.
- Los modelos MediaPipe se sirven locales con caché de 24 h; no dependen de CDN.
- Si la VM queda ociosa 7 días con CPU < 20 %, Oracle puede reclamarla:
  durante la feria hay tráfico suficiente; fuera de ella, un ping diario evita
  el reclamo.
