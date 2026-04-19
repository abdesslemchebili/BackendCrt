const PDFDocument = require('pdfkit');

/**
 * Certificat PDF (complété par cachet / signature sur support officiel papier si besoin).
 * @param {{ fullName: string, issuedAt: Date, certificateId?: string }} opts
 * @returns {Promise<Buffer>}
 */
function buildVolunteerCertificatePdf(opts) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    const w = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const left = doc.page.margins.left;

    doc.save();
    doc.lineWidth(1.2).strokeColor('#1e293b').rect(left, 40, w, doc.page.height - 80).stroke();
    doc.restore();

    doc.fillColor('#0f172a').fontSize(10).text('Croissant Rouge Tunisien · Antenne Radès', left, 56, {
      width: w,
      align: 'center',
    });
    doc.moveDown(1.2);
    doc.fontSize(22).font('Helvetica-Bold').text('CERTIFICAT DE BÉNÉVOLAT', { align: 'center' });
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(10).fillColor('#475569').text(`Document numérique émis le ${opts.issuedAt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`, {
      align: 'center',
    });
    if (opts.certificateId) {
      doc.fontSize(8).text(`Réf. : ${opts.certificateId}`, { align: 'center' });
    }

    doc.moveDown(2.5);
    doc.fillColor('#0f172a').fontSize(12).text('Le bureau de l’antenne certifie que', left, doc.y, {
      width: w,
      align: 'center',
    });
    doc.moveDown(1.8);
    doc.fontSize(20).font('Helvetica-Bold').text(opts.fullName, { align: 'center' });
    doc.font('Helvetica').fontSize(12);
    doc.moveDown(2);

    doc
      .fillColor('#334155')
      .text(
        "a contribué aux actions du Croissant Rouge Tunisien dans le cadre du bénévolat associatif, avec engagement et solidarité au service des personnes et des familles accompagnées par l’antenne.",
        left,
        doc.y,
        { width: w, align: 'justify', lineGap: 4 },
      );

    doc.moveDown(2);
    doc
      .fontSize(10)
      .fillColor('#64748b')
      .text(
        "Ce document est établi à partir du registre interne après validation par trois membres du bureau. Le cachet officiel et les signatures manuscrites peuvent être apposés sur la version imprimée remise au bénévole.",
        left,
        doc.y,
        { width: w, align: 'justify', lineGap: 3 },
      );

    doc.moveDown(3);
    const sigY = doc.y;
    doc.strokeColor('#cbd5e1').lineWidth(0.5);
    doc.moveTo(left + w * 0.15, sigY).lineTo(left + w * 0.35, sigY).stroke();
    doc.moveTo(left + w * 0.65, sigY).lineTo(left + w * 0.85, sigY).stroke();
    doc.fontSize(8).fillColor('#94a3b8').text('Signature bureau', left + w * 0.15, sigY + 6, { width: w * 0.2, align: 'center' });
    doc.text('Cachet antenne (papier)', left + w * 0.65, sigY + 6, { width: w * 0.2, align: 'center' });

    doc.fontSize(8).fillColor('#94a3b8').text('Validé électroniquement (trois validations du bureau).', left, doc.page.height - 100, {
      width: w,
      align: 'center',
    });

    doc.end();
  });
}

module.exports = { buildVolunteerCertificatePdf };
