# 60 · Soixante

## Installation et mise en service

### Dépendances

Prérequis : Python, Node.js avec npm, et PowerShell. Depuis la racine du dépôt,
créez l’environnement Python et installez les dépendances du backend :

```powershell
Set-Location 'C:\chemin\vers\60-soixante'
Copy-Item .env.example .env
py -m venv .venv
& '.\.venv\Scripts\Activate.ps1'
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Le fichier `.env` se trouve à la racine du dépôt. Remplacez les valeurs
d’exemple, notamment `DJANGO_SECRET_KEY`, par des valeurs propres à votre
environnement. Pour générer une clé Django depuis le dossier `backend` :

```powershell
Set-Location 'C:\chemin\vers\60-soixante\backend'
& '..\.venv\Scripts\Activate.ps1'
python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
```

Installez ensuite les dépendances frontend avec le lockfile :

```powershell
Set-Location 'C:\chemin\vers\60-soixante\frontend'
npm ci
npm run build
```

### Base de données et configuration VAPID

Configurez `VAPID_ADMIN_EMAIL` au format `mailto:adresse@example.com`, puis
générez la paire de clés depuis `backend` :

```powershell
Set-Location 'C:\chemin\vers\60-soixante\backend'
& '..\.venv\Scripts\Activate.ps1'
python manage.py generate_vapid_keys
```

La commande affiche `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`. Copiez-les dans
le `.env` racine, dans l’environnement approprié. La clé privée est un secret :
ne la placez jamais dans le frontend, dans un journal partagé ou dans Git. Le
frontend ne reçoit que la clé publique via l’API.

Appliquez toutes les migrations, y compris celles de l’application `planning`,
puis vérifiez la configuration :

```powershell
python manage.py migrate
python manage.py check
python manage.py test planning
```

Pour le développement, `.env.example` configure SQLite, `DEBUG` et les origines
locales de Vite. Dans deux terminaux PowerShell, démarrez le backend puis le
frontend :

```powershell
Set-Location 'C:\chemin\vers\60-soixante\backend'
& '..\.venv\Scripts\Activate.ps1'
python manage.py runserver 127.0.0.1:8000
```

```powershell
Set-Location 'C:\chemin\vers\60-soixante\frontend'
npm run dev -- --host 127.0.0.1
```

Vite transmet les appels `/api/` au backend local. En production, configurez
`DJANGO_ENV=production`, `DJANGO_DEBUG=false`, les hôtes et origines HTTPS
autorisés, les paramètres PostgreSQL si utilisés, ainsi que les clés VAPID
dans l’environnement du déploiement. Les cookies sécurisés, la redirection
HTTPS et HSTS sont activés en production par les paramètres Django. Si
l’application est derrière un reverse proxy, activez
`DJANGO_USE_HTTPS_PROXY=true` uniquement si ce proxy définit correctement
`X-Forwarded-Proto`.

## Planification des rappels d’étude

Les rappels sont traités par la commande Django `send_reminders`. Elle doit être
exécutée chaque minute. Configurez les variables `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` et `VAPID_ADMIN_EMAIL` dans le fichier `.env` du projet.
Générez une paire avec `python manage.py generate_vapid_keys` depuis le dossier
`backend`, puis ajoutez une adresse au format `mailto:adresse@example.com`.

### Développement Windows

Depuis PowerShell, dans le dossier du projet :

```powershell
Set-Location 'C:\chemin\vers\60-soixante\backend'
& '..\.venv\Scripts\Activate.ps1'
while ($true) { python manage.py send_reminders; Start-Sleep -Seconds 60 }
```

Pour une exécution sans terminal ouvert, créez une tâche dans le Planificateur
de tâches Windows :

1. Déclencheur : quotidien, avec répétition toutes les 1 minute et durée
   indéfinie.
2. Action : démarrer le programme `python.exe` de l’environnement virtuel.
3. Arguments : `manage.py send_reminders`.
4. Démarrer dans : chemin absolu du dossier `backend`.
5. Configurez le compte de la tâche pour qu’il puisse lire le `.env` à la racine
   du projet.

### Production

Configurez le cron de l’hébergeur pour exécuter la commande chaque minute, en
remplaçant les chemins par ceux de l’environnement et du déploiement :

```cron
* * * * * /chemin/vers/venv/bin/python /chemin/vers/projet/backend/manage.py send_reminders
```

La tâche écrit un résumé des envois réussis sur la sortie standard et journalise
les erreurs d’envoi sans inclure les clés VAPID.

## Checklist de sécurité

Points vérifiés dans le code et les tests pour cette fonctionnalité :

- [x] Authentification par session Django (`SessionAuthentication`) ; aucun JWT
  ni jeton de session n’est stocké dans `localStorage` ou `sessionStorage`.
- [x] Les écritures passent par le wrapper API avec cookies de session et
  `X-CSRFToken`. La vérification CSRF est active pour les écritures, y compris
  le heartbeat, l’abonnement et le désabonnement.
- [x] Les vues de planning sont authentifiées et filtrent les créneaux et
  abonnements par `request.user` ; les ressources d’un autre utilisateur
  renvoient 404. Les tests couvrent les accès non authentifiés et IDOR.
- [x] Les entrées sont validées par les serializers et services. L’accès aux
  données utilise l’ORM ; aucune route d’administration n’est déclarée dans
  `bemnotes/urls.py`.
- [x] La clé privée VAPID est lue depuis l’environnement uniquement ; l’API
  n’expose que la clé publique. `.env` est ignoré par Git et `.env.example`
  contient des valeurs VAPID vides.
- [x] En production, `DEBUG` ne peut pas être activé ; les origines CORS/CSRF
  doivent être explicites et HTTPS. Les cookies de session/CSRF, HTTPS, HSTS,
  CSP et en-têtes de sécurité sont configurés côté serveur.
- [x] Les notifications contiennent uniquement un titre, la matière, l’heure,
  l’URL interne et un tag d’occurrence ; aucun identifiant étudiant, courriel,
  jeton ou autre donnée de session n’est transmis.

Avant chaque déploiement, vérifier que les vraies valeurs sont fournies par le
gestionnaire de secrets de l’environnement, que `.env` n’est pas suivi par Git,
que les origines correspondent exactement au frontend HTTPS, et que le cron ou
la tâche planifiée s’exécute avec le bon environnement Python et le bon fichier
`.env`.
