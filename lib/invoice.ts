import PDFDocument from 'pdfkit'

export type InvoicePdfInput = {
  invoiceNumber: string
  issuedAt: Date
  customerName: string
  customerEmail: string
  customerCompany?: string | null
  customerAddress?: string | null
  planName: string
  billingCycle: string
  grossAmountInr: number
  discountInr: number
  finalAmountInr: number
  razorpayPaymentId?: string | null
  razorpayOrderId?: string | null
}

export async function generateInvoicePdfBuffer(input: InvoicePdfInput): Promise<Buffer> {
  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    // Header
    doc.fillColor('#0B514B').fontSize(22).font('Helvetica-Bold').text('TrackzySoft', 50, 50)
    doc.fillColor('#5F6F6B').fontSize(10).font('Helvetica').text('Field Operations & Visit Management Platform', 50, 76)

    doc.fillColor('#10302C').fontSize(18).font('Helvetica-Bold').text('TAX INVOICE', 400, 50, { align: 'right' })
    doc.fillColor('#5F6F6B').fontSize(10).font('Helvetica')
      .text(`Invoice #: ${input.invoiceNumber}`, 350, 76, { align: 'right' })
      .text(
        `Date (IST): ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(input.issuedAt)}`,
        350,
        92,
        { align: 'right' },
      )

    doc.moveTo(50, 122).lineTo(545, 122).strokeColor('#EDE6D8').stroke()

    // Billed To
    doc.fillColor('#0B4F4A').fontSize(10).font('Helvetica-Bold').text('BILLED TO', 50, 140)
    doc.fillColor('#10302C').fontSize(12).font('Helvetica-Bold').text(input.customerName, 50, 156)
    doc.fillColor('#52645F').fontSize(10).font('Helvetica').text(input.customerEmail, 50, 173)
    if (input.customerCompany) doc.text(input.customerCompany, 50, 188)
    if (input.customerAddress) doc.text(input.customerAddress, 50, 203, { width: 260 })

    // Payment Ref
    doc.fillColor('#0B4F4A').fontSize(10).font('Helvetica-Bold').text('PAYMENT DETAILS', 340, 140)
    doc.fillColor('#52645F').fontSize(10).font('Helvetica')
      .text(`Method: Razorpay`, 340, 156)
      .text(`Payment ID: ${input.razorpayPaymentId || '—'}`, 340, 172)
      .text(`Order ID: ${input.razorpayOrderId || '—'}`, 340, 188)

    // Table header
    const tableTop = 245
    doc.rect(50, tableTop, 495, 28).fill('#0B4F4A')
    doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica-Bold')
      .text('Description', 62, tableTop + 9)
      .text('Billing Cycle', 280, tableTop + 9)
      .text('Amount (INR)', 420, tableTop + 9, { width: 115, align: 'right' })

    // Line item
    const rowY = tableTop + 40
    doc.fillColor('#10302C').fontSize(10).font('Helvetica-Bold').text(`${input.planName} Plan Subscription`, 62, rowY)
    doc.fillColor('#52645F').font('Helvetica').text(input.billingCycle, 280, rowY)
    doc.fillColor('#10302C').text(`Rs ${input.grossAmountInr.toFixed(2)}`, 420, rowY, { width: 115, align: 'right' })

    let summaryY = rowY + 34
    doc.moveTo(50, summaryY).lineTo(545, summaryY).strokeColor('#EDE6D8').stroke()
    summaryY += 16

    if (input.discountInr > 0) {
      doc.fillColor('#16703B').fontSize(10).font('Helvetica')
        .text('Coupon Discount', 320, summaryY)
        .text(`- Rs ${input.discountInr.toFixed(2)}`, 420, summaryY, { width: 115, align: 'right' })
      summaryY += 20
    }

    doc.fillColor('#0B4F4A').fontSize(13).font('Helvetica-Bold')
      .text('Total Paid', 320, summaryY)
      .text(`Rs ${input.finalAmountInr.toFixed(2)}`, 420, summaryY, { width: 115, align: 'right' })

    doc.fillColor('#7E8B86').fontSize(9).font('Helvetica')
      .text('Thank you for using TrackzySoft. This is a computer-generated invoice.', 50, 740, { align: 'center' })

    doc.end()
  })
}
