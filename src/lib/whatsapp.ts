import { cleanWhatsAppPhone } from '@/lib/workshop-theme'

/**
 * Genera un enlace de WhatsApp formateado con un mensaje amigable para el cliente.
 */
export function buildWhatsAppLink(
  phone: string,
  customerName: string,
  plate: string,
  workshopName: string,
  trackingUrl: string,
  statusText: string
): string {
  const cleanPhone = cleanWhatsAppPhone(phone)

  // Construir el mensaje en texto plano UTF-8 limpio (sin emojis de 4 bytes que api.whatsapp.com pueda corromper)
  const message = `Hola *${customerName}*, te saludamos de *${workshopName}*.\n\nTu motocicleta con placa *${plate}* ha actualizado su estado a: *${statusText}*.\n\nPuedes revisar el estado en tiempo real, fotos y aprobar presupuestos en el siguiente enlace:\n${trackingUrl}\n\n¡Gracias por confiar en nosotros!`

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
}
