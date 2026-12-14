import { jsPDF } from 'jspdf';
import { format } from 'date-fns';
import { ServiceOrder, Settings, Supplier } from '../types';

export interface TechnicalReportData {
  description: string;
  procedures: string;
  nonConformities: string;
  includeValues?: boolean;
}

export const generateTechnicalReport = (
  order: ServiceOrder,
  customer?: any | null,
  technicians: any[] = [],
  settings?: Settings | null,
  reportData?: TechnicalReportData,
  supplier?: Supplier | null
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - (margin * 2);

  // Helper for text wrapping and positioning
  let y = 20;
  const checkNewPage = (height: number) => {
    if (y + height > 280) {
      doc.addPage();
      y = 20;
      return true;
    }
    return false;
  };

  // Header Background
  doc.setFillColor(37, 99, 235); // blue-600
  doc.rect(0, 0, pageWidth, 35, 'F');

  // Title
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.text('RELATÓRIO TÉCNICO DE SERVIÇO', margin, 12);
  
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  const companyName = settings?.companyName || supplier?.name || order.companyNameSnapshot || 'Giga Elétrica';
  const companyTaxId = settings?.companyTaxId || supplier?.taxId || order.companyTaxIdSnapshot;
  const companyPhone = supplier?.phone || '';
  const companyAddress = settings?.companyAddress || supplier?.address || order.companyAddressSnapshot;
  
  doc.text(`Empresa: ${companyName}`, margin, 18);
  
  const details = [];
  if (companyTaxId) details.push(`CNPJ/CPF: ${companyTaxId}`);
  if (companyPhone) details.push(`Fone: ${companyPhone}`);
  if (companyAddress) details.push(`End: ${companyAddress}`);
  
  const detailsStr = details.join(' | ');
  const splitDetails = doc.splitTextToSize(detailsStr, contentWidth);
  doc.text(splitDetails, margin, 23);
  
  let headerY = 23 + (splitDetails.length * 4) + 1;
  
  const techNames = technicians.length > 0 
    ? technicians.map((t: any) => t.name).join(' / ') 
    : 'Responsável não informado';
  const splitTechNames = doc.splitTextToSize(`Técnicos: ${techNames}`, contentWidth - 85);
  doc.text(splitTechNames, margin, headerY);
  headerY += (splitTechNames.length * 4) + 5;

  y = headerY > 42 ? headerY : 42;
  doc.setTextColor(0, 0, 0);

  // Column Layout for Dados do Cliente e Info do Serviço
  const colWidth = contentWidth / 2 - 5;
  
  // Section: Cliente
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(37, 99, 235);
  doc.text('DADOS DO CLIENTE', margin, y);
  y += 1.5;
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.3);
  doc.line(margin, y, margin + colWidth, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text(`Cliente: ${customer?.name || order.customerNameSnapshot || 'N/A'}`, margin, y);
  y += 4;
  if (customer?.contactName || customer?.contactPhone) {
    const contactText = `${customer?.contactName || ''}${customer?.contactName && customer?.contactPhone ? ' - ' : ''}${customer?.contactPhone || ''}`;
    doc.setFont('helvetica', 'bold');
    doc.text(`Contato: ${contactText}`, margin, y);
    doc.setFont('helvetica', 'normal');
    y += 4;
  }
  const splitAddr = doc.splitTextToSize(`Endereço: ${customer?.address || order.customerAddressSnapshot || 'N/A'}`, colWidth);
  doc.text(splitAddr, margin, y);
  y += (splitAddr.length * 4);
  doc.text(`Telefone: ${customer?.phone || 'N/A'}`, margin, y);

  const leftColumnY = y;

  // Section: Serviço (Right Column)
  y = 42;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(37, 99, 235);
  doc.text('INFORMAÇÕES DO SERVIÇO', margin + colWidth + 10, y);
  y += 1.5;
  doc.line(margin + colWidth + 10, y, pageWidth - margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  const dateToDisplay = order.executionDate || order.createdAt;
  const dateStr = dateToDisplay ? format(new Date(dateToDisplay.replace('Z', '')), 'dd/MM/yyyy') : 'N/A';
  doc.text(`Data: ${dateStr}`, margin + colWidth + 10, y);
  y += 4;
  doc.text(`OS Nº: ${order.orderNumber || order.id.substring(0, 8).toUpperCase()}`, margin + colWidth + 10, y);
  y += 4;
  doc.text(`Tempo Executado: ${order.hoursWorked || 0} horas`, margin + colWidth + 10, y);

  if (reportData?.includeValues) {
    y += 4;
    const budgetValue = order.totalValue || 0;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(16, 185, 129); // emerald-600
    doc.text(`Valor da OS: R$ ${budgetValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, margin + colWidth + 10, y);
    doc.setTextColor(0, 0, 0);
  }

  y = Math.max(leftColumnY, y) + 8;

  // Helper for compact sections
  const drawCompactSection = (title: string, content: string, color: [number, number, number] = [37, 99, 235]) => {
    checkNewPage(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(title, margin, y);
    y += 1.5;
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    
    const lines = (content || 'N/A').split('\n');
    lines.forEach(line => {
      if (line.trim() === '') {
        y += 2;
        return;
      }
      const splitText = doc.splitTextToSize(line, contentWidth);
      checkNewPage(splitText.length * 4 + 2);
      doc.text(splitText, margin, y);
      y += (splitText.length * 4) + 1;
    });
    y += 4;
  };

  // Sections
  drawCompactSection('DESCRIÇÃO DO SERVIÇO', reportData?.description || order.description || 'N/A');
  drawCompactSection('PROCEDIMENTOS TÉCNICOS', reportData?.procedures || 'N/A');
  
  if (reportData?.nonConformities) {
    drawCompactSection('NÃO CONFORMIDADES', reportData.nonConformities, [220, 38, 38]);
  }

  // Materials (Compact table)
  if (order.parts && order.parts.length > 0) {
    checkNewPage(15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(37, 99, 235);
    doc.text('MATERIAIS E EQUIPAMENTOS', margin, y);
    y += 1.5;
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
    
    doc.setFontSize(7.5);
    doc.text('QTD', margin + 2, y);
    doc.text('DESCRIÇÃO DO ITEM', margin + 20, y);
    y += 3;
    doc.setDrawColor(230, 230, 230);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
    
    doc.setFont('helvetica', 'normal');
    order.parts.forEach(p => {
      const splitPartName = doc.splitTextToSize(p.name, contentWidth - 25);
      const rowHeight = splitPartName.length * 4;
      checkNewPage(rowHeight);
      doc.text(p.quantity.toString(), margin + 2, y);
      doc.text(splitPartName, margin + 20, y);
      y += Math.max(4, rowHeight);
    });
    y += 5;
  }

  // Footnote message
  if (settings?.technicalReportDefaultMessage) {
    checkNewPage(12);
    y += 2;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    const splitMsg = doc.splitTextToSize(settings.technicalReportDefaultMessage, pageWidth - (margin * 2));
    doc.text(splitMsg, margin, y);
    doc.setTextColor(0, 0, 0);
    y += (splitMsg.length * 3.5) + 4;
  }

  // Signatures
  y += 5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.2);
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');

  const techsToSign = technicians.length > 0 ? technicians : [{ name: 'TÉCNICO' }];
  
  // Calculate total signature block height to avoid splitting signatures between pages
  const totalSignatureHeight = (techsToSign.length * 25) + 10;
  checkNewPage(totalSignatureHeight);

  techsToSign.forEach((tech: any) => {
    y += 18;
    
    // Add signature image if available
    if (tech.signature) {
      try {
        const sigWidth = 40;
        const sigHeight = 15;
        doc.addImage(tech.signature, 'PNG', margin + (70 - sigWidth) / 2, y - 16, sigWidth, sigHeight);
      } catch (e) {
        console.error('Error adding tech signature to report:', e);
      }
    }
    
    doc.line(margin, y, margin + 70, y);
    doc.text(`ASSINATURA: ${tech.name.toUpperCase()}`, margin + 35, y + 4, { align: 'center' });
    y += 5;
  });

  // Place client signature next to the last tech
  const lastTechY = y - 5;
  doc.line(pageWidth - margin - 70, lastTechY, pageWidth - margin, lastTechY);
  doc.text('ASSINATURA CLIENTE', pageWidth - margin - 35, lastTechY + 4, { align: 'center' });

  y += 10;

  // Photos (Very compact grid) after signatures
  const handlePhotosOnOnePage = (photos: string[], title: string) => {
    if (photos && photos.length > 0) {
      // Ensure we have enough space for title + at least one row of photos
      if (y + 45 > 280) {
        doc.addPage();
        y = 20;
      }
      
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(37, 99, 235);
      doc.text(title, margin, y);
      y += 5;
      
      let xPos = margin;
      const imgSize = 40; // Slightly larger for better visibility
      const spacing = 5;

      photos.forEach((photo) => {
        if (!photo) return;
        
        // If the photo doesn't fit horizontally, start a new row
        if (xPos + imgSize > pageWidth - margin) {
          xPos = margin;
          y += imgSize + spacing;
        }
        
        // If the new row doesn't fit vertically, add a new page
        if (y + imgSize > 280) {
          doc.addPage();
          y = 20;
          xPos = margin;
          
          // Re-add title context on new page
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7);
          doc.text(`${title} (continuação)`, margin, 15);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
        }
        
        try {
          // Detect image format from Base64 prefix
          let format = 'JPEG';
          if (photo.startsWith('data:image/png')) format = 'PNG';
          if (photo.startsWith('data:image/webp')) format = 'WEBP';
          
          doc.addImage(photo, format, xPos, y, imgSize, imgSize, undefined, 'FAST');
        } catch (e) {
          console.error('Error adding photo to PDF:', e);
          doc.setDrawColor(200, 200, 200);
          doc.rect(xPos, y, imgSize, imgSize, 'S');
          doc.setFontSize(6);
          doc.text('Erro na imagem', xPos + imgSize/2, y + imgSize/2, { align: 'center' });
        }
        xPos += imgSize + spacing;
      });
      y += imgSize + 10;
    }
  };

  handlePhotosOnOnePage(order.beforePhotos || [], 'REGISTRO FOTOGRÁFICO: INÍCIO');
  handlePhotosOnOnePage(order.afterPhotos || [], 'REGISTRO FOTOGRÁFICO: CONCLUSÃO');
  handlePhotosOnOnePage(order.servicePhotos || [], 'REGISTRO FOTOGRÁFICO: SERVIÇO / DETALHES');

  // Part Photos
  const partPhotos = (order.parts || [])
    .filter(p => p.photoUrl)
    .map(p => p.photoUrl as string);
  
  handlePhotosOnOnePage(partPhotos, 'REGISTRO FOTOGRÁFICO: MATERIAIS / PEÇAS');


  if (reportData?.includeValues) {
    try {
      // Create a temporary jsPDF instance for the Work Order PDF and extract its pages or draw them
      // Or we can invoke workOrder PDF generation logic / append new page with OS details
      doc.addPage();
      
      // We render a compact or full summary of the OS on the new page
      doc.setFillColor(49, 46, 129);
      doc.rect(0, 0, pageWidth, 25, 'F');
      doc.setFontSize(16);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.text('ORDEM DE SERVIÇO VINCULADA', margin, 16);

      let osY = 35;
      doc.setFontSize(10);
      doc.setTextColor(31, 41, 55);
      doc.text(`Nº da OS: ${order.orderNumber || order.id.substring(0, 8).toUpperCase()}`, margin, osY);
      osY += 6;
      doc.text(`Cliente: ${customer?.name || order.customerNameSnapshot || 'N/A'}`, margin, osY);
      osY += 6;
      doc.text(`Data de Execução: ${dateStr}`, margin, osY);
      osY += 6;
      doc.text(`Tempo Trabalhado Total: ${order.hoursWorked || 0} horas`, margin, osY);
      osY += 6;
      doc.text(`KM Rodado: ${order.kmDriven || 0} km`, margin, osY);
      osY += 10;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('DESCRIÇÃO DA OS:', margin, osY);
      osY += 6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const splitOsDesc = doc.splitTextToSize(order.description || 'Nenhuma descrição informada.', contentWidth);
      doc.text(splitOsDesc, margin, osY);
      osY += (splitOsDesc.length * 5) + 10;

      // Work Sessions if any
      const sessions = (order as any).workSessions || [];
      if (sessions.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('HISTÓRICO DE SESSÕES DE TRABALHO DA OS:', margin, osY);
        osY += 8;

        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text('Início', margin, osY);
        doc.text('Fim', margin + 35, osY);
        doc.text('Duração', margin + 70, osY);
        doc.text('Status', margin + 100, osY);
        doc.text('Procedimento', margin + 130, osY);
        osY += 4;
        doc.setDrawColor(200, 200, 200);
        doc.line(margin, osY, pageWidth - margin, osY);
        osY += 5;

        doc.setFont('helvetica', 'normal');
        sessions.forEach((s: any) => {
          if (osY > 270) {
            doc.addPage();
            osY = 20;
          }
          const sStart = s.startTime ? format(new Date(s.startTime), 'dd/MM/yy HH:mm') : '-';
          const sEnd = s.endTime ? format(new Date(s.endTime), 'dd/MM/yy HH:mm') : '-';
          doc.text(sStart, margin, osY);
          doc.text(sEnd, margin + 35, osY);
          doc.text(`${s.duration || 0}h`, margin + 70, osY);
          doc.text(s.billed ? 'COBRADO' : 'PENDENTE', margin + 100, osY);
          const sDesc = doc.splitTextToSize(s.description || '-', 50);
          doc.text(sDesc, margin + 130, osY);
          osY += Math.max(6, sDesc.length * 4);
        });
        osY += 10;
      }

      // Financial Total
      doc.setFillColor(243, 244, 246);
      doc.rect(margin, osY, contentWidth, 15, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(49, 46, 129);
      doc.text('VALOR TOTAL DA ORDEM DE SERVIÇO:', margin + 5, osY + 10);
      doc.text(`R$ ${(order.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, pageWidth - margin - 5, osY + 10, { align: 'right' });
    } catch (e) {
      console.error('Error appending OS page:', e);
    }
  }

  // Page numbering
  const pageCount = (doc.internal as any).pages?.length - 1 || 1;
  const developerInfo = "Desenvolvedor Giga Eletrica Fone 43996118806 Joaquim Tavora PR";
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    const footerText = `Página ${i} de ${pageCount} | Gerado em ${format(new Date(), 'dd/MM/yyyy HH:mm')} | ${developerInfo}`;
    doc.text(footerText, pageWidth / 2, 290, { align: 'center' });
  }

  const fileName = `RELATORIO_TECNICO_${order.orderNumber || order.id.substring(0, 8)}.pdf`;
  doc.save(fileName);
};
