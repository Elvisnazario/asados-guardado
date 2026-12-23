# Asados Guardado — PWA de Gestión de Menú y Pedidos

## Descripción general

**Asados Guardado** es una Aplicación Web Progresiva (PWA) con arquitectura desacoplada diseñada para la operación diaria de un restaurante: gestión de menú, control de inventario/stock, recepción de pedidos en tiempo real y reportes administrativos.

El objetivo del proyecto es ofrecer una herramienta ligera, instalable en dispositivos móviles y tolerante a cambios de infraestructura, separando estrictamente la capa de presentación, la lógica de negocio y la persistencia de datos.

---

## Arquitectura del sistema

El sistema se estructura bajo un modelo **cliente-servidor desacoplado** con despliegue distribuido en la nube y entrega continua (CI/CD):

```text
[ Cliente / Android (PWA) ]
          │ HTTPS (Static Assets + Service Worker)
          ▼
[ Frontend Estático — Netlify CDN ]
          │ REST API (JSON / CORS)
          ▼
[ Backend API REST — Render ]
          │ SQL / Pool de conexiones
          ▼
[ Base de Datos PostgreSQL Serverless — Neon ]

